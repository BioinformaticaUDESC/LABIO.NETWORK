import { requireOptionalNativeModule } from 'expo-modules-core';

export type BedtoolsOperation = 'intersect' | 'coverage' | 'closest' | 'merge' | 'sort';
export type LabioBedtoolsTaskInput = {
  inputA: string;
  inputB?: string;
  operation: BedtoolsOperation;
};

const LabioBedtools = requireOptionalNativeModule<any>('LabioBedtools');

export function isLabioBedtoolsAvailable(): boolean {
  return LabioBedtools != null;
}

export async function runBedtoolsTask(input: LabioBedtoolsTaskInput): Promise<any> {
  if (!LabioBedtools) {
    throw new Error('LabioBedtools native module is not available in this build');
  }
  return await LabioBedtools.runTask(input.inputA, input.inputB || '', input.operation);
}

export default LabioBedtools;
