import React, { useEffect, useState } from 'react';
import { SafeAreaView, Text, View } from 'react-native';

import {
  fastpVersion,
  isLabioFastpAvailable
} from '../modules/labio-fastp';

export default function VinaTest() {
  const [status, setStatus] = useState('Preparando fastp...');

  useEffect(() => {
    async function run() {
      try {
        console.log('[LABIO FASTP TEST] iniciando');

        if (!isLabioFastpAvailable()) {
          throw new Error(
            'LabioFastp native module indisponivel'
          );
        }

        const result = await fastpVersion();

        console.log(
          '[LABIO FASTP TEST]',
          JSON.stringify(result)
        );

        setStatus(
          JSON.stringify(result, null, 2)
        );
      } catch (err: any) {
        console.error(
          '[LABIO FASTP TEST ERROR]',
          err?.message || err
        );

        setStatus(
          `ERRO: ${err?.message || String(err)}`
        );
      }
    }

    run();
  }, []);

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: '#ffffff',
        padding: 20
      }}
    >
      <View style={{ marginTop: 40 }}>
        <Text
          style={{
            fontSize: 22,
            fontWeight: '700',
            marginBottom: 20
          }}
        >
          LABIO fastp Test
        </Text>

        <Text selectable>
          {status}
        </Text>
      </View>
    </SafeAreaView>
  );
}
