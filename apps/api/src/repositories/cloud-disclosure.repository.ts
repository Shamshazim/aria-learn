import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';

/** X-02, migration 035: which cloud disclosure a parent accepted. Two columns on `parent`. */
export type CloudDisclosureRepository = Readonly<{
  acceptedVersion(parentId: string): Promise<string | null>;
  accept(parentId: string, version: string, at: Date): Promise<void>;
}>;

const SQL = {
  acceptedVersion: 'SELECT cloud_disclosure_version FROM parent WHERE id = $1',
  accept: `UPDATE parent SET cloud_disclosure_version = $2, cloud_disclosure_accepted_at = $3
           WHERE id = $1`,
};

export function createCloudDisclosureRepository(db: Queryable): CloudDisclosureRepository {
  return {
    acceptedVersion: async (parentId) => {
      const { rows } = await runQuery<{ cloud_disclosure_version: string | null }>({
        db,
        operation: 'cloudDisclosure.acceptedVersion',
        sql: SQL.acceptedVersion,
        params: [parentId],
      });
      return rows[0]?.cloud_disclosure_version ?? null;
    },
    accept: async (parentId, version, at) => {
      await runQuery({
        db,
        operation: 'cloudDisclosure.accept',
        sql: SQL.accept,
        params: [parentId, version, at],
      });
    },
  };
}
