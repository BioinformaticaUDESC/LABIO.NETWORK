import { requireOptionalNativeModule } from 'expo-modules-core';

const LabioPython = requireOptionalNativeModule<any>('LabioPython');

export function isLabioPythonAvailable():boolean {
  return LabioPython != null;
}

export async function runBiopythonTask(input:{
  operation:string;
  sequenceContent:string;
  threads:number;
}) {
  if(!LabioPython) throw new Error('LabioPython native module is not available');
  return JSON.parse(await LabioPython.runBiopythonTask(
    input.operation,input.sequenceContent,input.threads
  ));
}

export async function runSpadesTask(input:{
  reads1Content:string;
  reads2Content:string;
  threads:number;
  mode?:string;
  memoryGb?:number;
}) {
  if(!LabioPython) throw new Error('LabioPython native module is not available');
  return JSON.parse(await LabioPython.runSpadesTask(
    input.reads1Content,input.reads2Content,input.threads,
    input.mode || 'isolate',Math.max(1,Number(input.memoryGb || 2))
  ));
}

export default LabioPython;
