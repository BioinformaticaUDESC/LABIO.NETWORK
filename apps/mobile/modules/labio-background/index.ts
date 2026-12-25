import { requireOptionalNativeModule } from 'expo-modules-core';

const LabioBackground = requireOptionalNativeModule<any>('LabioBackground');

export type LabioBackgroundConfig = {
  apiBase: string;
  accessToken: string;
  nodeId: string;
  capabilities: string[];
};

export function isLabioBackgroundAvailable(): boolean {
  return LabioBackground != null;
}

export async function startLabioBackground(
  config: LabioBackgroundConfig
): Promise<boolean> {
  if (!LabioBackground) return false;
  return Boolean(await LabioBackground.start(
    config.apiBase,
    config.accessToken,
    config.nodeId,
    config.capabilities
  ));
}

export async function stopLabioBackground(): Promise<boolean> {
  if (!LabioBackground) return false;
  return Boolean(await LabioBackground.stop());
}

export async function isLabioBackgroundRunning(): Promise<boolean> {
  if (!LabioBackground) return false;
  return Boolean(await LabioBackground.isRunning());
}

export function addLabioBackgroundTickListener(listener:()=>void):{remove:()=>void}{
  if(!LabioBackground) return {remove:()=>{}};
  const subscription=LabioBackground.addListener('onTick',listener);
  return {remove:()=>subscription?.remove?.()};
}
