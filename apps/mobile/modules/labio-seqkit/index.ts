import { requireOptionalNativeModule } from 'expo-modules-core';

export type SeqKitOperation = 'stats' | 'seq' | 'fx2tab' | 'grep' | 'translate';

export type LabioSeqKitTaskInput = {
  inputContent: string;
  operation: SeqKitOperation;
  options?: {
    minLength?: number;
    maxLength?: number;
    reverse?: boolean;
    complement?: boolean;
    removeGaps?: boolean;
    pattern?: string;
    geneticCode?: number;
  };
  threads: number;
};

export type LabioSeqKitTaskResult = {
  ok: boolean;
  engine: string;
  version: string;
  operation?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioSeqKit = requireOptionalNativeModule<any>('LabioSeqKit');

export function isLabioSeqKitAvailable(): boolean {
  return LabioSeqKit != null;
}

export async function seqKitVersion(): Promise<LabioSeqKitTaskResult> {
  if (!LabioSeqKit) throw new Error('LabioSeqKit native module is not available in this build');
  return await LabioSeqKit.version();
}

export async function runSeqKitTask(input: LabioSeqKitTaskInput): Promise<LabioSeqKitTaskResult> {
  if (!LabioSeqKit) throw new Error('LabioSeqKit native module is not available in this build');
  return await LabioSeqKit.runTask(
    input.inputContent,
    input.operation,
    input.options ?? {},
    Math.max(1, Math.floor(input.threads))
  );
}

export default LabioSeqKit;
