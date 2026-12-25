import { requireOptionalNativeModule } from 'expo-modules-core';

export type BcftoolsOperation = 'view' | 'stats' | 'query';
export type LabioBcftoolsTaskInput = {
  inputContent: string;
  operation: BcftoolsOperation;
};

const LabioBcftools = requireOptionalNativeModule<any>('LabioBcftools');

export function isLabioBcftoolsAvailable(): boolean {
  return LabioBcftools != null;
}

export async function runBcftoolsTask(input: LabioBcftoolsTaskInput): Promise<any> {
  if (!LabioBcftools) {
    throw new Error('LabioBcftools native module is not available in this build');
  }
  return await LabioBcftools.runTask(input.inputContent, input.operation);
}

export default LabioBcftools;
