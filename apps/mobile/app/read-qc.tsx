import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  Text,
  View
} from 'react-native';

import {
  fastpVersion,
  isLabioFastpAvailable,
  type LabioFastpVersionResult
} from '../modules/labio-fastp';

export default function ReadQcScreen() {
  const [loading, setLoading] = useState(true);
  const [result, setResult] =
    useState<LabioFastpVersionResult | null>(null);
  const [error, setError] =
    useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        if (!isLabioFastpAvailable()) {
          throw new Error(
            'LabioFastp native module is not available'
          );
        }

        const nativeResult =
          await fastpVersion();

        setResult(nativeResult);

        console.log(
          '[LABIO READ QC]',
          JSON.stringify(nativeResult)
        );
      } catch (err: any) {
        const message =
          err?.message || String(err);

        setError(message);

        console.error(
          '[LABIO READ QC ERROR]',
          message
        );
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: '#ffffff'
      }}
    >
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          paddingTop: 40
        }}
      >
        <Text
          style={{
            fontSize: 30,
            fontWeight: '700'
          }}
        >
          Read QC
        </Text>

        <Text
          style={{
            fontSize: 16,
            marginTop: 6,
            opacity: 0.6
          }}
        >
          FASTQ quality control and preprocessing
        </Text>

        <View
          style={{
            marginTop: 32,
            padding: 20,
            borderWidth: 1,
            borderColor: '#e5e5e5',
            borderRadius: 18
          }}
        >
          <Text
            style={{
              fontSize: 13,
              opacity: 0.55,
              marginBottom: 6
            }}
          >
            Engine
          </Text>

          <Text
            style={{
              fontSize: 22,
              fontWeight: '600'
            }}
          >
            fastp
          </Text>

          {loading && (
            <View
              style={{
                marginTop: 24,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12
              }}
            >
              <ActivityIndicator />

              <Text>
                Checking native engine...
              </Text>
            </View>
          )}

          {!loading && result && (
            <View
              style={{
                marginTop: 24,
                gap: 10
              }}
            >
              <Text>
                Native engine: Ready
              </Text>

              <Text>
                Architecture: {result.architecture}
              </Text>

              <Text>
                Device: {result.device}
              </Text>

              <Text>
                {result.message}
              </Text>
            </View>
          )}

          {!loading && error && (
            <Text
              style={{
                marginTop: 24
              }}
            >
              Error: {error}
            </Text>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
