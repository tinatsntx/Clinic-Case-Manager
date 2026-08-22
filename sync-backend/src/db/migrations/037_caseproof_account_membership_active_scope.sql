LOCK TABLE caseproof_account_memberships IN SHARE MODE;

DO $caseproof_active_membership_scope$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM caseproof_account_memberships
    WHERE status = 'active'
      AND deleted_at IS NULL
    GROUP BY account_id, user_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'CaseProof active membership scope is ambiguous.'
      USING ERRCODE = '23505';
  END IF;
END
$caseproof_active_membership_scope$;

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_account_memberships_account_user_active_idx
  ON caseproof_account_memberships (account_id, user_id)
  WHERE status = 'active' AND deleted_at IS NULL;

DO $caseproof_active_membership_index$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index index_record
    INNER JOIN pg_catalog.pg_class index_relation
      ON index_relation.oid = index_record.indexrelid
    INNER JOIN pg_catalog.pg_class table_relation
      ON table_relation.oid = index_record.indrelid
    INNER JOIN pg_catalog.pg_namespace table_namespace
      ON table_namespace.oid = table_relation.relnamespace
    WHERE table_namespace.nspname = 'public'
      AND table_relation.relname = 'caseproof_account_memberships'
      AND index_relation.relname = 'caseproof_account_memberships_account_user_active_idx'
      AND index_record.indisunique
      AND index_record.indisvalid
      AND index_record.indisready
      AND index_record.indnkeyatts = 2
      AND index_record.indnatts = 2
      AND ARRAY(
        SELECT attribute.attname
        FROM unnest(index_record.indkey) WITH ORDINALITY AS key_column(attnum, position)
        INNER JOIN pg_catalog.pg_attribute attribute
          ON attribute.attrelid = index_record.indrelid
         AND attribute.attnum = key_column.attnum
        ORDER BY key_column.position
      ) = ARRAY['account_id', 'user_id']::name[]
      AND pg_get_expr(index_record.indpred, index_record.indrelid) =
        '((status = ''active''::text) AND (deleted_at IS NULL))'
  ) THEN
    RAISE EXCEPTION 'CaseProof active membership index does not match its contract.'
      USING ERRCODE = '55000';
  END IF;
END
$caseproof_active_membership_index$;
