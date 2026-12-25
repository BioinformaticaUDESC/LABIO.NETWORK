import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

const NAVY = '#08245C';
const TEAL = '#08A69C';

type Props = {
  mode?: 'stacked' | 'inline';
};

export function LabioBrand({ mode = 'inline' }: Props) {
  if (mode === 'stacked') {
    return (
      <View style={styles.stacked}>
        <View style={styles.largeMark}>
          <Ionicons
            name="ellipse-outline"
            size={82}
            color={TEAL}
            style={StyleSheet.absoluteFillObject}
          />
          <Ionicons name="git-network-outline" size={42} color={TEAL} />
        </View>

        <Text style={styles.largeLabio}>LABIO</Text>
        <Text style={styles.largeMobile}>Mobile</Text>
      </View>
    );
  }

  return (
    <View style={styles.inline}>
      <View style={styles.smallMark}>
        <Ionicons
          name="ellipse-outline"
          size={48}
          color={TEAL}
          style={StyleSheet.absoluteFillObject}
        />
        <Ionicons name="git-network-outline" size={25} color={TEAL} />
      </View>

      <View style={styles.inlineText}>
        <Text style={styles.inlineLabio}>LABIO</Text>
        <Text style={styles.inlineMobile}> Mobile</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stacked: {
    alignItems: 'center',
  },

  largeMark: {
    width: 82,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
  },

  largeLabio: {
    marginTop: 14,
    color: NAVY,
    fontSize: 48,
    lineHeight: 52,
    fontWeight: '500',
    letterSpacing: 1,
  },

  largeMobile: {
    color: TEAL,
    fontSize: 33,
    lineHeight: 38,
    fontWeight: '700',
  },

  inline: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  smallMark: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },

  inlineText: {
    marginLeft: 7,
    flexDirection: 'row',
    alignItems: 'center',
  },

  inlineLabio: {
    color: NAVY,
    fontSize: 25,
    fontWeight: '800',
  },

  inlineMobile: {
    color: TEAL,
    fontSize: 25,
    fontWeight: '700',
  },
});
