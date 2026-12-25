import { requireOptionalNativeModule } from 'expo-modules-core';

export type SamtoolsOperation = 'view' | 'flagstat' | 'stats' | 'depth';

export type LabioSamtoolsTaskInput = {
  inputContent: string;
  operation: SamtoolsOperation;
  threads: number;
};

export type LabioSamtoolsTaskResult = {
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

const LabioSamtools = requireOptionalNativeModule<any>('LabioSamtools');

export function isLabioSamtoolsAvailable(): boolean {
  return LabioSamtools != null;
}

export async function runSamtoolsTask(
  input: LabioSamtoolsTaskInput
): Promise<LabioSamtoolsTaskResult> {
  if (!LabioSamtools) {
    throw new Error('LabioSamtools native module is not available in this build');
  }
  return await LabioSamtools.runTask(
    input.inputContent,
    input.operation,
    Math.max(1, Math.floor(input.threads))
  );
}

export default LabioSamtools;
