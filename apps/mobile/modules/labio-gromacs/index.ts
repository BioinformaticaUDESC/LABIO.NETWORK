import { requireOptionalNativeModule } from 'expo-modules-core';

export type GromacsTaskInput = {
  tprBase64: string;
  threads: number;
  maxSteps?: number;
};

const LabioGromacs = requireOptionalNativeModule<any>('LabioGromacs');

export function isLabioGromacsAvailable():boolean{
  return LabioGromacs != null;
}

export async function gromacsVersion(){
  if(!LabioGromacs) throw new Error('LabioGromacs native module is not available');
  return await LabioGromacs.version();
}

export async function runGromacsTask(input:GromacsTaskInput){
  if(!LabioGromacs) throw new Error('LabioGromacs native module is not available');
  return await LabioGromacs.runTask(
    input.tprBase64,
    input.threads,
    Math.max(0, Number(input.maxSteps || 0))
  );
}

export default LabioGromacs;
