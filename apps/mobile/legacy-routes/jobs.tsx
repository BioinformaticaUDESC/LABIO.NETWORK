import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LabioBrand } from '@/components/labio/LabioBrand';

const NAVY = '#08245C';
const TEAL = '#08A69C';
const MUTED = '#65718A';
const BORDER = '#E7EBEF';

const jobs = [
  {
    title: 'Docking Molecular',
    id: 'LB-42817',
    received: '07/05/2025 10:15',
    category: 'Bioinformática',
    estimate: '00:45:00',
    priority: 'Média',
    icon: 'git-network-outline',
    priorityColor: '#F59E0B',
    priorityBg: '#FFF4E4',
  },
  {
    title: 'Montagem de Genoma',
    id: 'LB-42818',
    received: '07/05/2025 10:32',
    category: 'Genômica',
    estimate: '02:30:00',
    priority: 'Alta',
    icon: 'analytics-outline',
    priorityColor: '#E11D48',
    priorityBg: '#FDE8EC',
  },
  {
    title: 'Alinhamento de Sequências',
    id: 'LB-42819',
    received: '07/05/2025 10:45',
    category: 'Bioinformática',
    estimate: '01:10:00',
    priority: 'Média',
    icon: 'document-text-outline',
    priorityColor: '#F59E0B',
    priorityBg: '#FFF4E4',
  },
];

export default function JobsScreen() {
  const [tab, setTab] = useState('Ativos');

  const tabs = ['Ativos', 'Em execução', 'Concluídos', 'Falhos'];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Ionicons name="menu-outline" size={39} color={NAVY} />

          <View style={styles.brand}>
            <LabioBrand />
          </View>

          <View style={styles.bell}>
            <Ionicons name="notifications-outline" size={34} color={NAVY} />
            <View style={styles.notificationDot} />
          </View>
        </View>

        <Text style={styles.title}>Meus Jobs</Text>

        <Text style={styles.subtitle}>
          Acompanhe suas tarefas e o histórico de execução.
        </Text>

        <View style={styles.tabs}>
          {tabs.map((item) => (
            <Pressable
              key={item}
              style={styles.tab}
              onPress={() => setTab(item)}
            >
              <Text
                style={[
                  styles.tabText,
                  tab === item && styles.tabTextActive,
                ]}
              >
                {item}
              </Text>

              {tab === item && <View style={styles.tabIndicator} />}
            </Pressable>
          ))}
        </View>

        <Text style={styles.activeTitle}>Ativos (3)</Text>

        {jobs.map((job) => (
          <Pressable key={job.id} style={styles.jobCard}>
            <View style={styles.jobIcon}>
              <Ionicons name={job.icon as any} size={39} color={TEAL} />
            </View>

            <View style={styles.jobCenter}>
              <Text style={styles.jobTitle}>{job.title}</Text>

              <Text style={styles.jobId}>Job #{job.id}</Text>

              <Text style={styles.received}>
                Recebido em {job.received}
              </Text>

              <View style={styles.categoryBadge}>
                <Text style={styles.categoryText}>{job.category}</Text>
              </View>
            </View>

            <View style={styles.jobRight}>
              <View style={styles.timeRow}>
                <Ionicons
                  name="time-outline"
                  size={20}
                  color={MUTED}
                />

                <View>
                  <Text style={styles.estimated}>Estimado</Text>
                  <Text style={styles.time}>{job.estimate}</Text>
                </View>
              </View>

              <View
                style={[
                  styles.priority,
                  { backgroundColor: job.priorityBg },
                ]}
              >
                <View
                  style={[
                    styles.priorityDot,
                    { backgroundColor: job.priorityColor },
                  ]}
                />

                <Text
                  style={[
                    styles.priorityText,
                    { color: job.priorityColor },
                  ]}
                >
                  {job.priority}
                </Text>
              </View>
            </View>
          </Pressable>
        ))}

        <Pressable style={styles.infoCard}>
          <View style={styles.infoIcon}>
            <Ionicons
              name="information-circle"
              size={43}
              color={TEAL}
            />
          </View>

          <View style={styles.infoText}>
            <Text style={styles.infoTitle}>Como funcionam os Jobs?</Text>

            <Text style={styles.infoBody}>
              Seu dispositivo recebe tarefas seguras em contêineres.
              {'\n'}Você contribui com computação e ganha créditos.
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={26} color={TEAL} />
        </Pressable>

        <Pressable style={styles.typesButton}>
          <Ionicons name="add-circle-outline" size={31} color={TEAL} />

          <Text style={styles.typesText}>
            Entenda os tipos de Jobs
          </Text>

          <Ionicons
            name="chevron-forward"
            size={27}
            color={TEAL}
            style={{ marginLeft: 'auto' }}
          />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: 25,
  },

  header: {
    height: 83,
    flexDirection: 'row',
    alignItems: 'center',
  },

  brand: {
    flex: 1,
    alignItems: 'center',
  },

  bell: {
    position: 'relative',
  },

  notificationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TEAL,
    position: 'absolute',
    top: 1,
    right: 0,
  },

  title: {
    color: NAVY,
    fontSize: 29,
    fontWeight: '800',
    marginTop: 7,
  },

  subtitle: {
    color: MUTED,
    fontSize: 15.5,
    marginTop: 5,
    marginBottom: 18,
  },

  tabs: {
    height: 56,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 17,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },

  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },

  tabText: {
    color: NAVY,
    fontWeight: '600',
    fontSize: 14,
    textAlign: 'center',
  },

  tabTextActive: {
    color: TEAL,
    fontWeight: '800',
  },

  tabIndicator: {
    position: 'absolute',
    left: 15,
    right: 15,
    bottom: 0,
    height: 4,
    backgroundColor: TEAL,
    borderRadius: 5,
  },

  activeTitle: {
    color: TEAL,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 22,
    marginBottom: 13,
  },

  jobCard: {
    minHeight: 154,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    marginBottom: 13,
    padding: 14,
    flexDirection: 'row',
    shadowColor: '#00163D',
    shadowOpacity: 0.035,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },

  jobIcon: {
    width: 70,
    height: 70,
    borderRadius: 14,
    backgroundColor: '#EAF8F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
    marginTop: 4,
  },

  jobCenter: {
    flex: 1,
    paddingTop: 2,
  },

  jobTitle: {
    color: NAVY,
    fontWeight: '800',
    fontSize: 16.5,
  },

  jobId: {
    color: MUTED,
    fontSize: 13,
    marginTop: 3,
  },

  received: {
    color: MUTED,
    fontSize: 12.5,
    marginTop: 4,
  },

  categoryBadge: {
    marginTop: 11,
    backgroundColor: '#EEF3FF',
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 7,
  },

  categoryText: {
    color: NAVY,
    fontWeight: '600',
    fontSize: 11.5,
  },

  jobRight: {
    width: 100,
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },

  timeRow: {
    flexDirection: 'row',
    gap: 5,
  },

  estimated: {
    color: MUTED,
    fontSize: 11.5,
  },

  time: {
    color: NAVY,
    fontWeight: '700',
    fontSize: 13,
    marginTop: 1,
  },

  priority: {
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
  },

  priorityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 7,
  },

  priorityText: {
    fontSize: 12,
    fontWeight: '700',
  },

  infoCard: {
    minHeight: 102,
    backgroundColor: '#EDF9F8',
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 8,
  },

  infoIcon: {
    marginRight: 13,
  },

  infoText: {
    flex: 1,
  },

  infoTitle: {
    color: NAVY,
    fontSize: 15,
    fontWeight: '800',
  },

  infoBody: {
    color: MUTED,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  typesButton: {
    height: 69,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: TEAL,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginTop: 15,
  },

  typesText: {
    color: TEAL,
    fontWeight: '700',
    fontSize: 15,
    marginLeft: 13,
  },
});
