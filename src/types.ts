export type MemoryPolicy = 'keep' | 'reset';
export type RunStatus = 'running' | 'delivered' | 'completed' | 'failed' | 'timeout';

export interface TeamMemberSpec {
  name: string;
  title?: string;
  vendor_name?: string;
  role: 'primary' | 'sub';
  agents_md?: string;
  skills?: string[];
  permissions?: {
    read?: string[];
    readwrite?: string[];
  };
}

export interface TeamSpec {
  name: string;
  goal: string;
  members: TeamMemberSpec[];
}

export interface CloneManifest {
  sourceFlowId?: string;
  runFlowId: string;
  staffIdMap: Record<string, string>;
  workspace: string;
  memoryPolicy: MemoryPolicy;
  createdAt: string;
}
