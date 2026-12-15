/**
 * The part of Node's built-in `node:sqlite` (Node 22.5+) used by the WhatsApp
 * Mac sync (spec §17.10). The project's @types/node (v20) doesn't have it yet;
 * delete this file when it's upgraded.
 */
declare module "node:sqlite" {
  type SQLValue = null | number | bigint | string | Uint8Array;

  export class StatementSync {
    all(...params: SQLValue[]): Record<string, SQLValue>[];
    get(...params: SQLValue[]): Record<string, SQLValue> | undefined;
  }

  export class DatabaseSync {
    constructor(path: string, options?: { open?: boolean; readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
