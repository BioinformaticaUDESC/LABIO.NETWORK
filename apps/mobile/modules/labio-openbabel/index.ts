import { requireOptionalNativeModule } from 'expo-modules-core';

export type OpenBabelTaskInput = {
  inputContent: string;
  inputFormat: string;
  outputFormat: string;
  addHydrogens?: boolean;
  generate3d?: boolean;
};

const LabioOpenBabel =
  requireOptionalNativeModule<any>('LabioOpenBabel');

export function isLabioOpenBabelAvailable():boolean{
  return LabioOpenBabel != null;
}

export async function openBabelVersion(){
  if(!LabioOpenBabel){
    throw new Error('LabioOpenBabel native module is not available');
  }
  return await LabioOpenBabel.version();
}

export async function runOpenBabelTask(input:OpenBabelTaskInput){
  if(!LabioOpenBabel){
    throw new Error('LabioOpenBabel native module is not available');
  }
  return await LabioOpenBabel.runTask(
    input.inputContent,
    input.inputFormat,
    input.outputFormat,
    Boolean(input.addHydrogens),
    Boolean(input.generate3d)
  );
}

export default LabioOpenBabel;
