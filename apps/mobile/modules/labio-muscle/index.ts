import { requireOptionalNativeModule } from 'expo-modules-core';

export type LabioMuscleTaskInput = {
  inputContent: string;
  threads: number;
  mode?: 'align'|'super5';
};

export type LabioMuscleTaskResult = {
  ok: boolean;
  engine: string;
  version?: string;
  mode?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  elapsedMs?: number;
  threads?: number;
  sequenceCount?: number;
  architecture?: string;
  device?: string;
  error?: string;
};

const LabioMuscle = requireOptionalNativeModule<any>('LabioMuscle');

export function isLabioMuscleAvailable():boolean{
  return LabioMuscle != null;
}

export async function runMuscleTask(
  input:LabioMuscleTaskInput
):Promise<LabioMuscleTaskResult>{
  if(!LabioMuscle){
    throw new Error('LabioMuscle native module is not available in this build');
  }

  return await LabioMuscle.runTask(
    input.inputContent,
    JSON.stringify({
      threads:Math.max(1,Math.floor(input.threads)),
      mode:input.mode || 'align'
    })
  );
}

export default LabioMuscle;
