<#
.SYNOPSIS
  Verifies a KadaiBook encrypted Postgres backup (.dump.age) by decrypting,
  restoring into a CLEAN, NON-PRODUCTION Postgres database, and asserting
  table presence, row counts, RLS flags, key policies, and ledger invariants.

.EXAMPLE
  .\scripts\verify-restore.ps1 `
    -EncryptedDumpPath .\kadaibook-public-2026-12-31.dump.age `
    -ChecksumPath .\kadaibook-public-2026-12-31.dump.age.sha256 `
    -IdentityKeyPath C:\safe\kadaibook-backup.key `
    -TargetDbUrl "postgresql://postgres:postgres@127.0.0.1:5432/kadaibook_restore_drill"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$EncryptedDumpPath,

  [Parameter(Mandatory = $true)]
  [string]$ChecksumPath,

  [Parameter(Mandatory = $true)]
  [string]$IdentityKeyPath,

  [Parameter(Mandatory = $true)]
  [string]$TargetDbUrl
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Fail-closed safety guard: never allow restoring into the linked production project.
$ProductionProjectRef = 'aylxoyvzjfjzmvumicdi'
if ($TargetDbUrl -imatch [regex]::Escape($ProductionProjectRef)) {
  Write-Error "ABORTED: TargetDbUrl appears to reference the production project ($ProductionProjectRef). Use a clean local or staging database only."
  exit 1
}

foreach ($tool in @('age', 'pg_restore', 'psql')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    Write-Error "Required tool not found on PATH: $tool"
    exit 1
  }
}

foreach ($file in @($EncryptedDumpPath, $ChecksumPath, $IdentityKeyPath)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    Write-Error "Required file not found: $file"
    exit 1
  }
}

# 1. Verify SHA-256 checksum of the encrypted archive before decrypting.
Write-Host 'Step 1/4: Verifying SHA-256 checksum...'
$expectedLine = (Get-Content -LiteralPath $ChecksumPath -Raw).Trim()
$expectedHash = ($expectedLine -split '\s+')[0].ToLowerInvariant()
if ($expectedHash -notmatch '^[a-f0-9]{64}$') {
  Write-Error "Invalid SHA-256 checksum format in $ChecksumPath"
  exit 1
}

$actualHash = (Get-FileHash -LiteralPath $EncryptedDumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne $expectedHash) {
  Write-Error "Checksum mismatch! Expected $expectedHash, got $actualHash"
  exit 1
}
Write-Host "  OK: SHA-256 matches ($actualHash)"

$tempDump = Join-Path ([System.IO.Path]::GetTempPath()) ("kadaibook-drill-" + [guid]::NewGuid().ToString('N') + '.dump')
$tempSql = Join-Path ([System.IO.Path]::GetTempPath()) ("kadaibook-drill-" + [guid]::NewGuid().ToString('N') + '.sql')

try {
  # 2. Decrypt to a temporary file (always deleted in finally).
  Write-Host 'Step 2/4: Decrypting archive with age...'
  & age -d -i $IdentityKeyPath -o $tempDump $EncryptedDumpPath
  if ($LASTEXITCODE -ne 0) {
    throw "age decryption failed with exit code $LASTEXITCODE"
  }
  $dumpSize = (Get-Item -LiteralPath $tempDump).Length
  if ($dumpSize -lt 1024) {
    throw "Decrypted dump is suspiciously small ($dumpSize bytes)."
  }
  Write-Host "  OK: Decrypted ($dumpSize bytes)"

  # 3. Restore into the clean non-production database.
  Write-Host 'Step 3/4: Restoring into target non-production database...'
  & pg_restore --dbname="$TargetDbUrl" --no-owner --no-privileges --clean --if-exists --exit-on-error "$tempDump"
  if ($LASTEXITCODE -ne 0) {
    throw "pg_restore failed with exit code $LASTEXITCODE"
  }
  Write-Host '  OK: pg_restore completed cleanly'

  # 4. Run structural, RLS, policy, and ledger invariant checks.
  Write-Host 'Step 4/4: Running RLS, policy, row-count, and ledger invariant checks...'
  $verificationSql = @'
DO $$
DECLARE
  expected_tables text[] := ARRAY[
    'shops', 'members', 'products', 'product_costs', 'customers',
    'bills', 'bill_items', 'payments', 'stock_moves', 'credit_entries',
    'suppliers', 'purchases', 'purchase_items', 'supplier_payments'
  ];
  tbl text;
  rls_on boolean;
  cnt bigint;
  cost_policy_cnt int;
  stock_mismatch_cnt int;
  bill_mismatch_cnt int;
BEGIN
  -- A. Verify all 14 public tables exist, have RLS enabled, and print row counts.
  FOREACH tbl IN ARRAY expected_tables LOOP
    SELECT c.relrowsecurity
      INTO rls_on
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = tbl;

    IF rls_on IS NULL THEN
      RAISE EXCEPTION 'Missing table in public schema: %', tbl;
    END IF;

    IF NOT rls_on THEN
      RAISE EXCEPTION 'RLS is DISABLED on table public.%', tbl;
    END IF;

    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO cnt;
    RAISE NOTICE 'TABLE public.% | rls=% | rows=%', tbl, rls_on, cnt;
  END LOOP;

  -- B. Verify owner-only product_costs policy exists.
  SELECT count(*)
    INTO cost_policy_cnt
    FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'product_costs';

  IF cost_policy_cnt < 1 THEN
    RAISE EXCEPTION 'Expected RLS policies on public.product_costs, found %', cost_policy_cnt;
  END IF;
  RAISE NOTICE 'POLICY CHECK OK: public.product_costs has % policies', cost_policy_cnt;

  -- C. Ledger invariant 1: product_stock_summary matches SUM(stock_moves.qty_change).
  SELECT count(*)
    INTO stock_mismatch_cnt
    FROM (
      SELECT p.id AS product_id,
             COALESCE(pss.stock_qty, 0) AS summary_qty,
             COALESCE((
               SELECT SUM(sm.qty_change)
                 FROM public.stock_moves sm
                WHERE sm.product_id = p.id
             ), 0) AS ledger_qty
        FROM public.products p
        LEFT JOIN public.product_stock_summary pss ON pss.product_id = p.id
    ) t
   WHERE abs(t.summary_qty - t.ledger_qty) > 0.0001;

  IF stock_mismatch_cnt > 0 THEN
    RAISE EXCEPTION 'Stock ledger mismatch detected on % product(s)', stock_mismatch_cnt;
  END IF;
  RAISE NOTICE 'LEDGER CHECK OK: product_stock_summary matches SUM(stock_moves.qty_change)';

  -- D. Ledger invariant 2: posted bills.total_paise = payments + positive credit entries.
  SELECT count(*)
    INTO bill_mismatch_cnt
    FROM (
      SELECT b.id,
             b.total_paise,
             COALESCE((
               SELECT SUM(pay.amount_paise)
                 FROM public.payments pay
                WHERE pay.bill_id = b.id
             ), 0) AS paid_paise,
             COALESCE((
               SELECT SUM(ce.amount_paise)
                 FROM public.credit_entries ce
                WHERE ce.ref_id = b.id AND ce.amount_paise > 0
             ), 0) AS credit_paise
        FROM public.bills b
       WHERE b.status = 'posted'
    ) x
   WHERE x.total_paise <> (x.paid_paise + x.credit_paise);

  IF bill_mismatch_cnt > 0 THEN
    RAISE EXCEPTION 'Bill settlement mismatch detected on % posted bill(s)', bill_mismatch_cnt;
  END IF;
  RAISE NOTICE 'LEDGER CHECK OK: posted bills.total_paise reconciles with payments + credit_entries';
END $$;
'@
  Set-Content -LiteralPath $tempSql -Value $verificationSql -Encoding UTF8
  & psql "$TargetDbUrl" -v ON_ERROR_STOP=1 -f "$tempSql"
  if ($LASTEXITCODE -ne 0) {
    throw "Verification SQL failed with exit code $LASTEXITCODE"
  }

  Write-Host 'SUCCESS: Restore verification drill passed all checks.'
} finally {
  # Always remove temporary unencrypted files.
  if (Test-Path -LiteralPath $tempDump) {
    Remove-Item -LiteralPath $tempDump -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $tempSql) {
    Remove-Item -LiteralPath $tempSql -Force -ErrorAction SilentlyContinue
  }
}
