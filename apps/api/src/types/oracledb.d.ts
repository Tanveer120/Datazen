declare module "oracledb" {
  export default oracledb;
  namespace oracledb {
    const OUT_FORMAT_OBJECT: number;
    const OUT_FORMAT_ARRAY: number;
    const BIND_IN: number;
    const BIND_OUT: number;
    const STRING: number;
    const NUMBER: number;
    const DATE: number;
    const DB_TYPE_NUMBER: { dbType: string };
    const DB_TYPE_CLOB: { dbType: string };
    let autoCommit: boolean;
    let outFormat: number;

    interface Pool {
      connectionsInUse: number;
      connectionsAvailable: number;
      getConnection(): Promise<Connection>;
      close(gracePeriodMillis?: number): Promise<void>;
    }

    interface Connection {
      execute<T = unknown>(sql: string, binds?: unknown[], options?: ExecuteOptions): Promise<ExecutionResult<T>>;
      executeMany<T = unknown>(sql: string, binds: unknown[][], options?: ExecuteManyOptions): Promise<ExecutionResult<T>>;
      ping(): Promise<void>;
      close(): Promise<void>;
      commit(): Promise<void>;
      rollback(): Promise<void>;
      break(): Promise<void>;
    }

    interface ExecuteOptions {
      maxRows?: number;
      outFormat?: number;
      autoCommit?: boolean;
      callTimeout?: number;
      fetchTypeHandler?: (metadata: MetaData) => { type: number } | undefined;
    }

    interface ExecuteManyOptions {
      bindDefs?: BindDef[];
      autoCommit?: boolean;
      batchErrors?: boolean;
    }

    interface BindDef {
      type: number;
      maxSize?: number;
    }

    interface ExecutionResult<T = unknown> {
      rows?: T[];
      metaData?: MetaData[];
      rowsAffected?: number;
      outBinds?: unknown;
    }

    interface MetaData {
      name?: string;
      dbType?: number;
      dbTypeName?: string;
      nullable?: boolean;
    }

    interface Lob {
      constructor: { name: string };
      getDbDirType(): unknown;
      close(): Promise<void>;
      [Symbol.asyncIterator](): AsyncIterator<Buffer>;
    }

    function createPool(config: PoolConfig): Promise<Pool>;
    function getConnection(config?: ConnectionConfig): Promise<Connection>;
  }

  interface PoolConfig {
    user?: string;
    password?: string;
    connectString?: string;
    poolMin?: number;
    poolMax?: number;
    poolIncrement?: number;
    poolTimeout?: number;
    queueTimeout?: number;
    poolPingInterval?: number;
    stmtCacheSize?: number;
    sessionCallback?: (conn: oracledb.Connection) => Promise<void> | void;
  }

  interface ConnectionConfig {
    user?: string;
    password?: string;
    connectString?: string;
    callTimeout?: number;
    fetchTypeHandler?: (metadata: oracledb.MetaData) => { type: number } | undefined;
  }
}
