"use client";

import { useEffect, useMemo, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { Check, ChevronDown, Copy, Search, Plus, Minus, Building2 } from "lucide-react";

type Campus = {
  id: string;
  sigla: string;
  unit: string;
  city: string;
  region: string;
  focus: string;
  address: string;
  infrastructure?: string[];
  phone?: string;
  email?: string;
  lat: number;
  lng: number;
  mapLabel?: string;
  labelDx?: number;
  labelDy?: number;
  labelAnchor?: "start" | "middle" | "end";
};

type TeamMember = {
  name: string;
  role: string;
  bio: string;
  lattes?: string;
  linkedin?: string;
  photo?: string;
};

type ProjectSubItem = {
  title: string;
  researcher?: string;
  affiliation?: string;
  summary?: string;
};

type ProjectItem = {
  title: string;
  status: string;
  researcher?: string;
  affiliation?: string;
  advisor?: string;
  summary?: string;
  groupSummary?: string;
  subprojects?: ProjectSubItem[];
};

type SoftwareItem = {
  id: string;
  name: string;
  category: string;
  summary: string;
  applications: string[];
  tutorial: string[];
};

type InfrastructureItem = {
  title: string;
  type: string;
  specs: string[];
};

type ResourceCategory = {
  title: string;
  description: string;
  links: { name: string; url: string; note: string }[];
};

type DashboardItem = {
  title: string;
  subtitle: string;
  description: string;
  stack: string[];
  linkLabel: string;
  linkUrl: string;
};

type GpuPartnerOffer = {
  name: string;
  availability: number;
  brlHour: number;
  useCase: string;
};

type SurveillancePoint = {
  id: string;
  unit: string;
  city: string;
  values: string[];
};

type GeneTrendValue = {
  year: "2024" | "2025" | "2026";
  value: number;
};

type GeneSurveillanceItem = {
  id: string;
  gene: string;
  markerType: string;
  domain: "Humano" | "Animal" | "Ambiente";
  classLabel: string;
  description: string;
  pathogenExamples: string[];
  values: GeneTrendValue[];
  highlights: string[];
};

type FictionalSurveillanceCase = {
  id: string;
  year: "2024" | "2025" | "2026";
  city: string;
  lat: number;
  lng: number;
  label: string;
  lineage: string;
  domain: "Humano" | "Animal" | "Ambiente";
  source: string;
  geneId: string;
  gene: string;
  load: number;
  note: string;
};

type MonitoringYearSummary = {
  year: "2024" | "2025" | "2026";
  badge: string;
  headline: string;
  summary: string;
  strategicReading: string;
  pathogenFocus: string[];
  geneFocus: string[];
  humanFocus: string[];
  animalFocus: string[];
  environmentFocus: string[];
};

type GeoJsonFeature = {
  type: string;
  properties: Record<string, any>;
  geometry: any;
};

type GeoJsonData = {
  type: string;
  features: GeoJsonFeature[];
};

const MAP_WIDTH = 820;
const MAP_HEIGHT = 560;
const HERO_HEADLINE =
  "LABIO: bioinformática moderna para problemas complexos em saúde, agricultura e biotecnologia.";

const MUNICIPALITY_SOURCES = [
  "https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-42-mun.json",
  "https://raw.githubusercontent.com/luizpedone/municipal-brazilian-geodata/master/minified/SC.json",
  "https://geo.saobentodosul.sc.gov.br/server/rest/services/00_PUBLICACOES/lim_municipios_sc/MapServer/0/query?where=1%3D1&outFields=nome,geocodigo,ano_refer&returnGeometry=true&outSR=4326&f=geojson",
];

const partners = ["UDESC", "UDESC - CEO", "UEMASUL - Maranhão", "UDESC - CAV", "UCB - Universidade Católica de Brasília"];

const associatedLabs = [
  {
    name: "Laboratório de Biotecnologia de Peptídeos",
    short: "CAV · Prof. Dr. Gustavo Felippe da Silva",
  },
  {
    name: "Laboratório de Bioquímica de Hemoparasitas e Vetores (LABHEV)",
    short: "CAV · Dr. Luiz Claudio Miletti",
  },
  {
    name: "Laboratório de Tecnologia Enzimática",
    short: "CAV · Dra. Maria de Lourdes Borba Magalhães",
  },
];

const researchAreas = [
  {
    title: "Virologia Computacional",
    description:
      "Análises estruturais, imunoinformática e descoberta de antivirais com foco em problemas emergentes.",
  },
  {
    title: "Metagenômica 16S e Shotgun",
    description:
      "Caracterização de microbiomas, vigilância genômica e integração entre amplicons, shotgun e machine learning.",
  },
  {
    title: "Biologia Sintética e Estrutural",
    description:
      "Docking, dinâmica molecular, modelagem de proteínas e exploração racional de biomoléculas.",
  },
];

const monitoringAreas = [
  { title: "Microbiologia", description: "Integração de dados microbiológicos, genômicos e laboratoriais." },
  { title: "Vírus", description: "Monitoramento molecular de vírus emergentes e diversidade genética." },
  { title: "Bactérias", description: "Vigilância de resistência, virulência e rastreabilidade genômica." },
  { title: "Metagenômica", description: "Perfis 16S e shotgun em contextos ambientais, animais e clínicos." },
  { title: "Epidemiologia Molecular", description: "Correlação entre origem geográfica, linhagens e transmissão." },
  { title: "Vigilância Integrada", description: "Dados regionais, painéis comparativos e ciência aplicada à decisão." },
];

const molecularLayers = {
  virus: {
    title: "Vírus",
    subtitle: "Gêneros e grupos de importância epidemiológica",
    items: [
      "Flavivirus — dengue, Zika, febre amarela, West Nile, Usutu e encefalite de Saint Louis",
      "Alphavirus — chikungunya, Mayaro e encefalites arbovirais",
      "Orthobunyavirus — arbovírus com relevância regional",
      "Orthopoxvirus — poxviroses e MPox",
      "Betacoronavirus — vigilância molecular respiratória",
      "Influenza A — linhagens zoonóticas e circulação animal",
    ],
  },
  bacterias: {
    title: "Patógenos prioritários",
    subtitle: "Organismos e marcadores relevantes na vigilância One Health",
    items: [
      "Salmonella enterica — cadeia avícola, resistência e vigilância genômica",
      "Influenza A — interface aves, fauna e saúde pública",
      "Dengue virus — circulação urbana e vigilância molecular",
      "Leptospira interrogans — ambiente, água e zoonoses",
      "Campylobacter jejuni — cadeia alimentar e produção animal",
      "Escherichia coli — resistência plasmidial, alimentos e ambiente",
    ],
  },
  animal: {
    title: "Animal / One Health",
    subtitle: "Eixos de monitoramento animal e interface saúde única",
    items: [
      "Avicultura — Salmonella, Campylobacter, E. coli e vírus de interesse sanitário",
      "Ruminantes — microbiota, patógenos entéricos e vigilância molecular",
      "Suínos — resistência bacteriana, viroses e circulação de linhagens",
      "Animais de companhia — patógenos zoonóticos e resistência antimicrobiana",
      "Fauna silvestre — reservatórios, spillover e ecologia de patógenos",
      "Ambiente e alimentos — água, solo e cadeia produtiva integrados",
    ],
  },
} as const;

const virusHotspots = [
  {
    id: "laguna-virus",
    label: "Laguna",
    lat: -28.4825,
    lng: -48.7806,
  },
  {
    id: "lages-virus",
    label: "Lages",
    lat: -27.8156,
    lng: -50.326,
  },
  {
    id: "chapeco-virus",
    label: "Chapecó",
    lat: -27.1004,
    lng: -52.6152,
  },
  {
    id: "florianopolis-virus",
    label: "Florianópolis",
    lat: -27.5949,
    lng: -48.5482,
  },
  {
    id: "joinville-virus",
    label: "Joinville",
    lat: -26.3045,
    lng: -48.8487,
  },
];

const surveillanceMetricLabels = ["V1", "V2", "V3", "V4", "V5"];

const march2026SurveillancePoints: SurveillancePoint[] = [
  {
    id: "concordia-mar-2026",
    unit: "ESF Guilherme Reich",
    city: "Concórdia",
    values: ["72", "35", "48,6", "50", "99"],
  },
  {
    id: "balneario-mar-2026",
    unit: "Hospital Municipal Ruth Cardoso",
    city: "Balneário Camboriú",
    values: ["90", "96", "106,7", "89", "85"],
  },
  {
    id: "chapeco-mar-2026",
    unit: "Pronto Atendimento Grande EFAPI",
    city: "Chapecó",
    values: ["90", "91", "101,4", "100", "97"],
  },
  {
    id: "mafra-mar-2026",
    unit: "Unidade de Pronto Atendimento UPA 24H Padre Aldo Seidel",
    city: "Mafra",
    values: ["45", "50", "111", "89", "68"],
  },
  {
    id: "floripa-norte-mar-2026",
    unit: "Unidade de Pronto Atendimento UPA Norte da Ilha",
    city: "Florianópolis",
    values: ["90", "63", "70", "67", "33"],
  },
  {
    id: "floripa-sul-mar-2026",
    unit: "Unidade de Pronto Atendimento UPA Sul da Ilha",
    city: "Florianópolis",
    values: ["90", "119", "132", "89", "35"],
  },
  {
    id: "joinville-mar-2026",
    unit: "UPA 24 Horas Aventureiro",
    city: "Joinville",
    values: ["90", "84", "93,3", "78", "100"],
  },
  {
    id: "criciuma-mar-2026",
    unit: "UPA da Boa Vista Dalbi Jose Sebastiana",
    city: "Criciúma",
    values: ["54", "54", "100", "89", "71"],
  },
  {
    id: "lages-mar-2026",
    unit: "UPA Dra Maria Gorete dos Santos",
    city: "Lages",
    values: ["45", "40", "88,9", "78", "74"],
  },
];

const monitoringYears = ["2024", "2025", "2026"] as const;

const geneSurveillanceSeries: GeneSurveillanceItem[] = [
  {
    id: "blaCTXM15",
    gene: "blaCTX-M-15",
    markerType: "Gene de resistência",
    domain: "Humano",
    classLabel: "Resistência bacteriana",
    description:
      "Marcador associado à circulação de enterobactérias resistentes em cadeias clínicas, alimentares e ambientais, com relevância para saúde humana, vigilância hospitalar e rastreabilidade molecular.",
    pathogenExamples: ["Salmonella enterica", "Escherichia coli", "Klebsiella pneumoniae"],
    values: [
      { year: "2024", value: 18 },
      { year: "2025", value: 30 },
      { year: "2026", value: 44 },
    ],
    highlights: ["Itajaí", "Joinville", "Florianópolis"],
  },
  {
    id: "tetA",
    gene: "tetA",
    markerType: "Gene de resistência",
    domain: "Animal",
    classLabel: "Produção animal e cadeia alimentar",
    description:
      "Marcador utilizado para acompanhar perfis de resistência relacionados a cadeias produtivas, biossegurança, microbiologia de alimentos e interface com saúde animal.",
    pathogenExamples: ["Campylobacter jejuni", "Salmonella enterica", "Escherichia coli"],
    values: [
      { year: "2024", value: 22 },
      { year: "2025", value: 27 },
      { year: "2026", value: 35 },
    ],
    highlights: ["Chapecó", "Concórdia", "Lages"],
  },
  {
    id: "pb2E627K",
    gene: "PB2-E627K",
    markerType: "Proteína viral / adaptação",
    domain: "Animal",
    classLabel: "Influenza A e interface aves-fauna",
    description:
      "Marcador usado em leitura integrada de influenza A para interface entre aves, fauna, território costeiro e risco de transbordamento para saúde pública.",
    pathogenExamples: ["Influenza A H5N1", "Influenza A aviária"],
    values: [
      { year: "2024", value: 8 },
      { year: "2025", value: 16 },
      { year: "2026", value: 28 },
    ],
    highlights: ["Laguna", "Florianópolis", "Joinville"],
  },
  {
    id: "ns1DENV2",
    gene: "NS1 / DENV-2",
    markerType: "Proteína viral",
    domain: "Humano",
    classLabel: "Arboviroses urbanas",
    description:
      "Proteína e marcador para acompanhar detecção de arbovírus em contexto urbano, vigilância em saúde pública e análise molecular de circulação regional.",
    pathogenExamples: ["Dengue virus 2", "Flavivirus urbanos"],
    values: [
      { year: "2024", value: 14 },
      { year: "2025", value: 24 },
      { year: "2026", value: 37 },
    ],
    highlights: ["Florianópolis", "Itajaí", "Criciúma"],
  },
  {
    id: "lipL32",
    gene: "lipL32",
    markerType: "Proteína / marcador molecular",
    domain: "Ambiente",
    classLabel: "Zoonoses e ambiente",
    description:
      "Marcador frequentemente associado à vigilância de Leptospira em ambientes hídricos, reservatórios animais e interface entre exposição ambiental e saúde humana.",
    pathogenExamples: ["Leptospira interrogans", "Leptospira spp."],
    values: [
      { year: "2024", value: 11 },
      { year: "2025", value: 18 },
      { year: "2026", value: 29 },
    ],
    highlights: ["Laguna", "Mafra", "Criciúma"],
  },
];

const fictionalSurveillanceCases: FictionalSurveillanceCase[] = [
  {
    id: "itajai-2024-minnesota",
    year: "2024",
    city: "Itajaí",
    lat: -26.9101,
    lng: -48.6705,
    label: "Salmonella Minnesota",
    lineage: "ST548",
    domain: "Humano",
    source: "alimentos / interface portuária",
    geneId: "blaCTXM15",
    gene: "blaCTX-M-15",
    load: 18,
    note: "Sinal inicial no litoral associado à vigilância de resistência em cadeia alimentar, circulação costeira e interface com saúde humana.",
  },
  {
    id: "chapeco-2024-campylobacter",
    year: "2024",
    city: "Chapecó",
    lat: -27.1004,
    lng: -52.6152,
    label: "Campylobacter jejuni",
    lineage: "Polo avícola",
    domain: "Animal",
    source: "produção animal / cadeia avícola",
    geneId: "tetA",
    gene: "tetA",
    load: 22,
    note: "Registro alinhado à vigilância de produção animal, biossegurança e monitoramento microbiológico no oeste catarinense.",
  },
  {
    id: "florianopolis-2024-dengue",
    year: "2024",
    city: "Florianópolis",
    lat: -27.5949,
    lng: -48.5482,
    label: "Dengue virus 2",
    lineage: "Cosmopolitan",
    domain: "Humano",
    source: "saúde pública urbana",
    geneId: "ns1DENV2",
    gene: "NS1 / DENV-2",
    load: 14,
    note: "Evento voltado à leitura de arboviroses urbanas, circulação molecular e vigilância em saúde humana em contexto costeiro.",
  },
  {
    id: "laguna-2024-leptospira",
    year: "2024",
    city: "Laguna",
    lat: -28.4825,
    lng: -48.7806,
    label: "Leptospira interrogans",
    lineage: "Interface água-fauna",
    domain: "Ambiente",
    source: "água / reservatórios / interface costeira",
    geneId: "lipL32",
    gene: "lipL32",
    load: 11,
    note: "Marcador associado à vigilância ambiental e à interface entre água, fauna e saúde pública.",
  },
  {
    id: "joinville-2025-ecoli",
    year: "2025",
    city: "Joinville",
    lat: -26.3045,
    lng: -48.8487,
    label: "Escherichia coli",
    lineage: "Plasmidial",
    domain: "Humano",
    source: "rede laboratorial / vigilância clínica",
    geneId: "blaCTXM15",
    gene: "blaCTX-M-15",
    load: 30,
    note: "Expansão para o norte do estado com foco em enterobactérias e resistência de importância clínica.",
  },
  {
    id: "concordia-2025-campylobacter",
    year: "2025",
    city: "Concórdia",
    lat: -27.2348,
    lng: -52.0273,
    label: "Campylobacter jejuni",
    lineage: "Produção animal",
    domain: "Animal",
    source: "produção intensiva / cadeia de alimentos",
    geneId: "tetA",
    gene: "tetA",
    load: 27,
    note: "Leitura integrada do eixo produtivo com interface entre saúde animal, alimentos e biossegurança.",
  },
  {
    id: "laguna-2025-influenza",
    year: "2025",
    city: "Laguna",
    lat: -28.4825,
    lng: -48.7806,
    label: "Influenza A H5N1",
    lineage: "Clado 2.3.4.4b",
    domain: "Animal",
    source: "aves / fauna costeira",
    geneId: "pb2E627K",
    gene: "PB2-E627K",
    load: 16,
    note: "Evento costeiro relacionado ao monitoramento de aves, fauna e interface com saúde pública.",
  },
  {
    id: "itajai-2025-dengue",
    year: "2025",
    city: "Itajaí",
    lat: -26.9101,
    lng: -48.6705,
    label: "Dengue virus 2",
    lineage: "Expansão litorânea",
    domain: "Humano",
    source: "saúde urbana / vigilância epidemiológica",
    geneId: "ns1DENV2",
    gene: "NS1 / DENV-2",
    load: 24,
    note: "Sinal de maior intensidade em região litorânea com vigilância urbana integrada.",
  },
  {
    id: "lages-2026-minnesota",
    year: "2026",
    city: "Lages",
    lat: -27.8156,
    lng: -50.326,
    label: "Salmonella Minnesota",
    lineage: "ST548",
    domain: "Humano",
    source: "cadeia alimentar / vigilância integrada",
    geneId: "blaCTXM15",
    gene: "blaCTX-M-15",
    load: 44,
    note: "Ampliação da leitura no planalto serrano com integração entre cadeia produtiva e vigilância molecular.",
  },
  {
    id: "chapeco-2026-campylobacter",
    year: "2026",
    city: "Chapecó",
    lat: -27.1004,
    lng: -52.6152,
    label: "Campylobacter jejuni",
    lineage: "Produção intensiva",
    domain: "Animal",
    source: "produção animal / biossegurança",
    geneId: "tetA",
    gene: "tetA",
    load: 35,
    note: "Consolidação do monitoramento em produção animal com leitura cruzada de biossegurança e saúde única.",
  },
  {
    id: "florianopolis-2026-influenza",
    year: "2026",
    city: "Florianópolis",
    lat: -27.5949,
    lng: -48.5482,
    label: "Influenza A H5N1",
    lineage: "Clado 2.3.4.4b",
    domain: "Animal",
    source: "fauna / aves costeiras",
    geneId: "pb2E627K",
    gene: "PB2-E627K",
    load: 28,
    note: "Registro voltado ao eixo costeiro, fauna, aves e vigilância integrada em saúde pública.",
  },
  {
    id: "criciuma-2026-dengue",
    year: "2026",
    city: "Criciúma",
    lat: -28.6775,
    lng: -49.3697,
    label: "Dengue virus 2",
    lineage: "Transmissão urbana",
    domain: "Humano",
    source: "saúde pública / arboviroses",
    geneId: "ns1DENV2",
    gene: "NS1 / DENV-2",
    load: 37,
    note: "Expansão da leitura de arboviroses no sul do estado com ênfase em saúde humana e ambiente urbano.",
  },
  {
    id: "mafra-2026-leptospira",
    year: "2026",
    city: "Mafra",
    lat: -26.1114,
    lng: -49.8052,
    label: "Leptospira interrogans",
    lineage: "Reservatórios ambientais",
    domain: "Ambiente",
    source: "água / reservatórios / solo",
    geneId: "lipL32",
    gene: "lipL32",
    load: 29,
    note: "Evento ligado à vigilância de zoonoses, ambiente e interface entre reservatórios animais e humanos.",
  },
];

const monitoringYearSummaries: MonitoringYearSummary[] = [
  {
    year: "2024",
    badge: "Sinal inicial",
    headline: "Primeiros indícios regionais integrando saúde humana, animal e ambiente",
    summary:
      "Em 2024, o painel apresenta um cenário inicial distribuído entre litoral, oeste e costa sul, conectando enterobactérias, arboviroses e zoonoses ambientais em uma leitura One Health.",
    strategicReading:
      "O recorte de 2024 mostra como a plataforma pode comunicar detecção precoce, distribuição territorial e associação entre organismos, genes e marcadores em diferentes interfaces epidemiológicas.",
    pathogenFocus: ["Salmonella Minnesota", "Campylobacter jejuni", "Dengue virus 2", "Leptospira interrogans"],
    geneFocus: ["blaCTX-M-15", "tetA", "NS1 / DENV-2", "lipL32"],
    humanFocus: ["arboviroses urbanas", "resistência em enterobactérias", "vigilância clínica"],
    animalFocus: ["produção avícola", "biossegurança", "cadeia alimentar"],
    environmentFocus: ["água", "costa", "interface fauna-ambiente"],
  },
  {
    year: "2025",
    badge: "Expansão regional",
    headline: "Circulação ampliada entre produção animal, costa e vigilância urbana",
    summary:
      "Em 2025, o monitoramento ganha densidade territorial com eventos em Joinville, Concórdia, Laguna e Itajaí, reforçando a ideia de circulação conectada entre polos produtivos, ambientes costeiros e centros urbanos.",
    strategicReading:
      "Este ano foi estruturado para ilustrar como o sistema compara rotas de disseminação, perfis moleculares e intensidades relativas em um painel integrado de saúde humana, animal e ambiental.",
    pathogenFocus: ["Escherichia coli", "Campylobacter jejuni", "Influenza A H5N1", "Dengue virus 2"],
    geneFocus: ["blaCTX-M-15", "tetA", "PB2-E627K", "NS1 / DENV-2"],
    humanFocus: ["rede laboratorial", "arboviroses costeiras", "saúde pública"],
    animalFocus: ["produção intensiva", "aves", "fauna costeira"],
    environmentFocus: ["costa catarinense", "monitoramento territorial", "integração espacial"],
  },
  {
    year: "2026",
    badge: "Consolidação One Health",
    headline: "Maior diversidade de organismos, marcadores e territórios monitorados",
    summary:
      "Em 2026, o painel integra Lages, Chapecó, Florianópolis, Criciúma e Mafra em uma leitura mais madura de vigilância, conectando cadeia produtiva, arboviroses, fauna e zoonoses ambientais.",
    strategicReading:
      "A composição de 2026 representa um estágio de consolidação do monitoramento, com maior densidade analítica, diversidade biológica e leitura integrada entre saúde pública, produção animal, ambiente e bioinformática.",
    pathogenFocus: ["Salmonella Minnesota", "Campylobacter jejuni", "Influenza A H5N1", "Dengue virus 2", "Leptospira interrogans"],
    geneFocus: ["blaCTX-M-15", "tetA", "PB2-E627K", "NS1 / DENV-2", "lipL32"],
    humanFocus: ["vigilância molecular", "arboviroses", "resistência antimicrobiana"],
    animalFocus: ["cadeia produtiva", "aves e fauna", "biossegurança animal"],
    environmentFocus: ["água e reservatórios", "território costeiro", "interface solo-fauna"],
  },
];

const campuses: Campus[] = [
  {
    id: "cav",
    sigla: "CAV",
    unit: "Centro de Ciências Agroveterinárias",
    mapLabel: "UDESC - CAV Lages",
    labelDx: 16,
    labelDy: -16,
    labelAnchor: "start",
    city: "Lages",
    region: "Serra Catarinense",
    focus: "Polo de coleta e processamento molecular com atuação em sequenciamento NGS, MiSeq 100 e Nanopore, WGS, metagenômica shotgun, metagenômica 16S, barcode, PCR, amplicons e rotinas associadas à biologia molecular.",
    address: "Av. Luiz de Camões, 2090, Conta Dinheiro, Lages - SC",
    infrastructure: [
      "Ponto de coleta e processamento para sequenciamento NGS.",
      "Fluxos com MiSeq 100 e Nanopore.",
      "WGS, metagenômica shotgun, metagenômica 16S, barcode, PCR e amplicons.",
    ],
    lat: -27.8156,
    lng: -50.326,
  },
  {
    id: "ceo",
    sigla: "UDESC - CEO",
    unit: "Centro de Educação Superior do Oeste",
    mapLabel: "UDESC - CEO",
    labelDx: 16,
    labelDy: -14,
    labelAnchor: "start",
    city: "Chapecó",
    region: "Oeste",
    focus: "Polo com atuação em microbiologia aplicada, antibiograma, cultivo de bactérias, ensaios laboratoriais e apoio à caracterização fenotípica e microbiológica de isolados de interesse regional.",
    address: "Rua Beloni Trombeta Zanin, 680E - Bairro Santo Antônio - Chapecó - SC, CEP: 89.815-630",
    infrastructure: [
      "Antibiograma e testes fenotípicos de sensibilidade.",
      "Cultivo bacteriano e ensaios microbiológicos.",
      "Apoio laboratorial à caracterização de isolados e vigilância regional.",
    ],
    phone: "(49) 2049-9524",
    email: "faleconosco.ceo@udesc.br",
    lat: -27.1004,
    lng: -52.6152,
  },
  {
    id: "ceresbioinfo",
    sigla: "CERES Biologia",
    unit: "Centro de Bioinformática — CERES",
    mapLabel: "UDESC CERES Laguna",
    labelDx: -10,
    labelDy: -18,
    labelAnchor: "end",
    city: "Laguna",
    region: "Sul",
    focus: "Unidade responsável pelo monitoramento epidemiológico, bioinformática e integração dos dados, com atuação em montagem de genomas, anotação funcional, WGS, RNA-seq, sequenciamento e suporte analítico de alto desempenho.",
    address: "R. Cel. Fernandes Martins, 270 - Progresso, Laguna - SC, 88790-000",
    phone: "(48) 3647-7900",
    infrastructure: [
      "Monitoramento epidemiológico, bioinformática e integração dos dados do laboratório.",
      "Montagem de genoma, anotação funcional, WGS e RNA-seq.",
      "Plataformas de sequenciamento e servidores de alto desempenho para análise computacional.",
      "Servidor dual Xeon E5-2696 v4 com 470 GB de RAM.",
      "Servidor com 6 GPUs NVIDIA Tesla V100 16 GB e 2 Xeon E5-2696 v4.",
      "Plataforma de sequenciamento Illumina MiSeq para dados NGS.",
    ],
    lat: -28.4825,
    lng: -48.7806,
  },
];

const stats = [
  { value: "10+", label: "Projetos ativos e concluídos" },
  { value: "03", label: "Áreas centrais de pesquisa" },
  { value: "03", label: "Polos estratégicos monitorados" },
  { value: "24/7", label: "Infraestrutura científica e computacional" },
];

const githubResources = [
  { title: "Pipelines Reprodutíveis", description: "Workflows para bioinformática, epidemiologia molecular, metagenômica e modelagem estrutural.", tag: "Workflows" },
  { title: "Scripts e Ferramentas", description: "Scripts em Python, R e Bash para automação de análises e geração de figuras.", tag: "Código" },
  { title: "Dashboards e Visualização", description: "Interfaces para monitoramento regional, mapas, painéis científicos e visualização bioinformática avançada.", tag: "Apps" },
  { title: "Documentação Técnica", description: "READMEs, tutoriais, protocolos e guias de uso para projetos colaborativos.", tag: "Docs" },
];

const privatePartnerName = "Parceiro privado de computação sob demanda";
const privatePartnerUpdatedAt = "Base de mercado capturada em 19 de março";
const privatePartnerOffers: GpuPartnerOffer[] = [
  { name: "RTX 3090", availability: 415, brlHour: 1.74, useCase: "entrada acessível para inferência, visualização e testes" },
  { name: "RTX 4090", availability: 863, brlHour: 3.83, useCase: "bioinformática acelerada, IA aplicada e workflows interativos" },
  { name: "RTX 5090", availability: 503, brlHour: 4.76, useCase: "modelagem avançada, visão computacional e cargas modernas" },
  { name: "L40S", availability: 64, brlHour: 6.85, useCase: "render, IA generativa e pipelines científicos intensivos" },
  { name: "A100", availability: 18, brlHour: 11.15, useCase: "treino, inferência robusta e cargas científicas maduras" },
  { name: "H100", availability: 12, brlHour: 18.59, useCase: "LLMs, docking em escala e simulações computacionais pesadas" },
  { name: "H200", availability: 17, brlHour: 32.99, useCase: "memória ampliada para IA pesada, multiômica e cargas de alto desempenho" },
  { name: "B200", availability: 2, brlHour: 108.96, useCase: "máximo desempenho para IA em larga escala e projetos premium" },
];

const dashboardCatalog: DashboardItem[] = [
  {
    title: "Santa Catarina Genomic Watch",
    subtitle: "Vigilância genômica regional",
    description:
      "Painel voltado ao acompanhamento territorial de sequências, linhagens, genes de resistência, metadados epidemiológicos e distribuição municipal em Santa Catarina.",
    stack: ["MapLibre", "deck.gl", "ECharts"],
    linkLabel: "Explorar MapLibre",
    linkUrl: "https://maplibre.org/",
  },
  {
    title: "One Health Surveillance Dashboard",
    subtitle: "Integração saúde humana, animal e ambiente",
    description:
      "Dashboard para integração de dados de vírus, bactérias, cadeia animal, ambiente, resistência antimicrobiana e vigilância molecular em abordagem One Health.",
    stack: ["MapLibre", "deck.gl", "Apache ECharts"],
    linkLabel: "Explorar deck.gl",
    linkUrl: "https://deck.gl/",
  },
  {
    title: "Microbiome & Metagenomics Explorer",
    subtitle: "Microbioma, 16S e shotgun",
    description:
      "Interface para visualização de abundância relativa, diversidade alfa e beta, heatmaps, ordenações e comparação entre grupos em estudos de microbioma.",
    stack: ["Apache ECharts", "Recharts", "QIIME 2 outputs"],
    linkLabel: "Explorar Apache ECharts",
    linkUrl: "https://echarts.apache.org/",
  },
  {
    title: "Viral Evolution & Structural Atlas",
    subtitle: "Virologia estrutural e evolução molecular",
    description:
      "Painel para variantes, proteínas virais, epítopos, docking, estruturas e comparação evolutiva, com foco em vigilância e descoberta molecular.",
    stack: ["RCSB PDB embeds", "AlphaFold DB", "ECharts"],
    linkLabel: "Explorar RCSB PDB",
    linkUrl: "https://www.rcsb.org/",
  },
  {
    title: "Genome Browser Workspace",
    subtitle: "Navegação genômica integrada",
    description:
      "Área para navegação em genomas, alinhamentos, regiões, genes e variantes, útil para dados de WGS, RNA-Seq e genômica comparativa.",
    stack: ["JBrowse 2", "igv.js"],
    linkLabel: "Explorar JBrowse 2",
    linkUrl: "https://jbrowse.org/",
  },
  {
    title: "Multi-Omics & Spatial Viewer",
    subtitle: "Integração avançada de dados multiômicos",
    description:
      "Espaço para visualização integrada de transcriptômica, proteômica, single-cell e dados espaciais, com apresentação moderna e colaborativa.",
    stack: ["Vitessce", "HiGlass"],
    linkLabel: "Explorar Vitessce",
    linkUrl: "https://vitessce.io/",
  },
];

const toolResources = [
  { title: "Pipelines Bioinformáticos", description: "Fluxos para genômica, metagenômica, transcriptômica e vigilância molecular.", tag: "Pipelines" },
  { title: "Ferramentas Computacionais", description: "Ambientes em Python, R, Bash, modelagem molecular, automação e ferramentas próprias com IA para triagem, interpretação e apoio analítico.", tag: "Software" },
  { title: "Bancos de Dados Biológicos", description: "Sequências, genomas, variantes, estruturas proteicas e metadados epidemiológicos.", tag: "Bancos" },
  { title: "Infraestrutura de Processamento", description: "Servidores, GPUs, sequenciamento NGS e recursos de computação científica.", tag: "Infraestrutura" },
];

const accessProtocol = {
  title: "Precisa processar seus dados? Faça seu cadastro",
  description:
    "Solicite seu acesso institucional ao ambiente computacional do laboratório para processamento de dados, análises reprodutíveis e execução de pipelines especializados.",
  ssh: "ssh usuario.udesc@192.168.1.7",
  note: "Acesso mediante cadastro, autorização e configuração prévia no ambiente institucional do laboratório.",
  formLabel: "Abrir página de cadastro",
  formHint: "O cadastro pode incluir nome completo, e-mail, instituição, tipo de dado, prazo e resumo da demanda analítica.",
};

const serviceAudiences = [
  {
    title: "Hospitais e saúde pública",
    description:
      "Apoio em vigilância genômica, análise de patógenos, interpretação molecular, monitoramento de surtos e construção de painéis epidemiológicos.",
  },
  {
    title: "Universidades e grupos de pesquisa",
    description:
      "Suporte técnico-científico para RNA-seq, 16S, shotgun, WGS, docking molecular, dinâmica molecular e desenho de pipelines reprodutíveis.",
  },
  {
    title: "Laboratórios e centros institucionais",
    description:
      "Estrutura para processamento de dados, automação de análises, padronização de fluxos, dashboards e organização de bases biológicas.",
  },
  {
    title: "Comunidade e extensão",
    description:
      "Capacitações, oficinas, ciência aberta, apoio a biodiversidade, formação de recursos humanos e integração entre universidade e sociedade.",
  },
];

const serviceTypes = [
  "Processamento de dados NGS",
  "Metagenômica 16S e shotgun",
  "RNA-seq e análise multiômica",
  "Vigilância molecular e epidemiologia genômica",
  "Docking molecular e dinâmica molecular",
  "Modelagem estrutural com IA",
  "Dashboards científicos e bancos de dados",
  "Treinamentos, consultoria e apoio técnico",
];

const softwareStack = [
  "Python",
  "R",
  "Bash",
  "Llama",
  "MetaGenona 16S AI",
  "QIIME 2 Triagem",
  "AutoDock Vina",
  "GROMACS",
  "Gnina",
  "Kraken 2",
  "Bracken",
  "Mothur",
  "QIIME 2",
  "AlphaFold",
  "ColabFold",
  "I-TASSER",
  "Amber",
];

const softwareCatalog: SoftwareItem[] = [
  {
    id: "metagenona16s-ai",
    name: "MetaGenona 16S AI",
    category: "Ferramenta própria com IA",
    summary: "Pipeline próprio voltado à triagem inteligente de metagenômica 16S, integrando QIIME 2, curadoria analítica e apoio de IA para interpretação inicial de amostras e priorização de fluxos.",
    applications: [
      "Triagem inicial de dados 16S",
      "Organização automática de amostras e metadados",
      "Apoio à leitura preliminar de diversidade e composição",
      "Priorização de pipelines para processamento posterior",
      "Integração com fluxos baseados em QIIME 2",
    ],
    tutorial: [
      `Tutorial 1 — Organizar leituras, metadados e estrutura do projeto

O fluxo da MetaGenona 16S AI foi pensado para funcionar como uma camada inicial de triagem antes do processamento aprofundado. A ideia central é padronizar diretórios, metadados e arquivos de entrada, permitindo que a IA faça uma leitura inicial do projeto e sugira a melhor rota analítica.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do projeto
cd ~/metagenona16s_ai

# 3) Ativar ambiente
conda activate metagenona16s

# 4) Organizar diretórios
mkdir -p input/fastq metadata reports triage logs

# 5) Exemplo de metadados
cat > metadata/sample-metadata.tsv << 'EOF'
sample-id	grupo	origem	plataforma
S1	controle	intestinal	MiSeq
S2	tratado	intestinal	MiSeq
EOF

Nesse modelo, a ferramenta recebe FASTQs, metadados e parâmetros básicos do estudo para iniciar a triagem automatizada.`,
      `Tutorial 2 — Rodar a triagem com base em QIIME 2

A MetaGenona 16S AI usa uma lógica de triagem construída sobre fluxos em QIIME 2, buscando identificar rapidamente qualidade geral, completude dos metadados, viabilidade do processamento e possíveis ajustes iniciais antes do denoising final.

# Exemplo de execução da triagem
metagenona16s-ai \
  --input-dir input/fastq \
  --metadata metadata/sample-metadata.tsv \
  --engine qiime2 \
  --output-dir triage

A saída esperada inclui relatórios resumidos, checagens preliminares e indicação da rota sugerida para processamento posterior.`,
      `Tutorial 3 — Gerar relatório inteligente de apoio analítico

Depois da triagem, a ferramenta pode consolidar um relatório inicial com foco em organização do projeto, verificação dos dados e interpretação preliminar para facilitar a tomada de decisão antes da análise completa.

# Gerar relatório consolidado
metagenona16s-ai report \
  --triage-dir triage \
  --output-dir reports

Os relatórios podem destacar consistência do conjunto, presença de grupos experimentais, sinais iniciais de diversidade e observações úteis para o próximo passo do pipeline.`,
      `Tutorial 4 — Encaminhar para o pipeline completo

Após a triagem, a MetaGenona 16S AI funciona como porta de entrada para o processamento mais aprofundado, especialmente em fluxos com QIIME 2, comparação entre grupos e análises downstream.

# Encaminhar para fluxo principal
metagenona16s-ai export \
  --triage-dir triage \
  --format qiime2 \
  --output-dir qiime2_ready

Resumo técnico:
A MetaGenona 16S AI atua como uma camada própria de triagem para estudos de metagenômica 16S, combinando organização de dados, leitura preliminar orientada por IA e preparação para pipelines completos em QIIME 2.`
    ],
  },
  {
    id: "qiime2-triagem",
    name: "QIIME 2 Triagem",
    category: "Ferramenta própria com IA",
    summary: "Camada de triagem rápida construída sobre QIIME 2 para avaliação preliminar de qualidade, metadados e consistência das amostras antes do processamento completo.",
    applications: [
      "Checagem preliminar de projetos 16S",
      "Avaliação inicial de FASTQs e metadados",
      "Triagem antes de DADA2 e taxonomia",
      "Padronização de entrada para workflows institucionais",
    ],
    tutorial: [
      `Tutorial 1 — Preparar o projeto para triagem

A proposta do QIIME 2 Triagem é oferecer uma entrada rápida e padronizada para projetos de microbioma, usando a base conceitual do QIIME 2 com foco em inspeção inicial e organização institucional.

ssh usuario.udesc@192.168.1.7
cd ~/qiime2_triagem
conda activate qiime2-amplicon
mkdir -p raw metadata triage_output`,
      `Tutorial 2 — Importar e validar dados

A ferramenta pode receber manifestos, metadados e leituras pareadas, avaliando integridade da estrutura do projeto e consistência das amostras.

qiime2-triagem \
  --manifest metadata/fq-manifest.tsv \
  --metadata metadata/sample-metadata.tsv \
  --output-dir triage_output`,
      `Tutorial 3 — Gerar sumário inicial

Após a validação, a triagem produz um resumo preliminar útil para decisão analítica, documentação do projeto e continuidade do processamento.

qiime2-triagem summarize \
  --input-dir triage_output \
  --report triage_output/summary.html`,
      `Tutorial 4 — Encaminhar para workflow completo

Com o projeto triado, os dados podem seguir para fluxos mais completos de QIIME 2, com denoising, taxonomia, filogenia e diversidade.

qiime2-triagem export \
  --input-dir triage_output \
  --output-dir ready_for_qiime2

Resumo técnico:
O QIIME 2 Triagem foi pensado como uma ferramenta própria para acelerar a avaliação inicial de projetos 16S, reduzindo retrabalho, organizando entradas e preparando o estudo para análises mais profundas.`
    ],
  },
  {
    id: "llama-bioinfo",
    name: "Llama Bioinfo Assistant",
    category: "Ferramenta própria com IA",
    summary: "Assistente próprio baseado em Llama para apoio em bioinformática, interpretação de resultados, documentação técnica, triagem de pipelines e automação de tarefas analíticas.",
    applications: [
      "Apoio analítico com IA local",
      "Interpretação inicial de saídas bioinformáticas",
      "Geração de documentação e relatórios",
      "Automação de rotinas em Python, R e Bash",
      "Suporte à triagem de pipelines científicos",
    ],
    tutorial: [
      `Tutorial 1 — Inicializar o ambiente do assistente

O Llama Bioinfo Assistant foi pensado como uma camada de IA local para apoio a rotinas científicas, leitura de resultados e automação de tarefas do laboratório.

ssh usuario.udesc@192.168.1.7
cd ~/llama_bioinfo
conda activate llama-bioinfo
mkdir -p inputs outputs prompts logs`,
      `Tutorial 2 — Rodar uma consulta analítica

A ferramenta pode receber instruções voltadas à interpretação de tabelas, sugestões de pipeline, documentação ou organização de saídas.

llama-bioinfo \
  --prompt "Interpretar sumário de diversidade alfa e sugerir próximos passos" \
  --input outputs/resultados.tsv \
  --out outputs/analise.txt`,
      `Tutorial 3 — Usar a IA para documentação técnica

Uma das aplicações práticas é gerar documentação de apoio, explicações resumidas e relatórios técnicos a partir de saídas já produzidas pelo pipeline.

llama-bioinfo doc \
  --input outputs/analise.txt \
  --out outputs/documentacao.md`,
      `Tutorial 4 — Integrar com fluxos próprios do laboratório

O assistente pode funcionar como apoio transversal aos pipelines institucionais, especialmente em metagenômica, genômica e biologia estrutural.

llama-bioinfo workflow \
  --mode bioinformatics \
  --input-dir outputs \
  --out outputs/workflow_suggestions.md

Resumo técnico:
O Llama Bioinfo Assistant representa a camada de IA própria do laboratório para suporte em interpretação, automação, documentação e organização de workflows bioinformáticos.`
    ],
  },
  {
    id: "vina",
    name: "AutoDock Vina",
    category: "Docking molecular",
    summary:
      "Solução de docking molecular rápido, ideal para triagem virtual, predição de poses e comparação inicial entre compostos.",
    applications: [
      "Triagem virtual de compostos",
      "Predição de poses de ligação",
      "Comparação inicial de afinidade entre ligantes",
      "Seleção de hits para redocking e dinâmica molecular",
    ],
    tutorial: [
      `Tutorial 1 — Preparar proteína e ligante em formatos compatíveis

O Vina trabalha com arquivos PDBQT. Na documentação atual, o preparo recomendado usa mk_prepare_receptor.py para o receptor e mk_prepare_ligand.py para o ligante. A própria documentação também alerta que PDB não é o formato ideal para pequenas moléculas, porque não preserva corretamente conectividade de ligações; para ligantes, prefira SDF.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do projeto
cd ~/docking_vina

# 3) Ativar ambiente
conda activate vina

# 4) Conferir se os programas estão acessíveis
vina --help | head
mk_prepare_receptor.py --help | head
mk_prepare_ligand.py --help | head

# 5) Organizar pastas
mkdir -p 01_receptor 02_ligands 03_config 04_runs 05_results

# 6) Exemplo de arquivos de entrada
# receptor já protonado: receptorH.pdb
# ligante em SDF: ligante.sdf

# Preparar receptor para PDBQT
mk_prepare_receptor.py \
  -i 01_receptor/receptorH.pdb \
  -o 01_receptor/receptor \
  -p

# Saída esperada:
# 01_receptor/receptor.pdbqt

# Preparar ligante para PDBQT
mk_prepare_ligand.py \
  -i 02_ligands/ligante.sdf \
  -o 02_ligands/ligante.pdbqt

# Saída esperada:
# 02_ligands/ligante.pdbqt

Se o receptor ainda estiver com moléculas que não devem entrar no docking, a documentação do Vina/Meeko informa que o preparo pode excluir componentes indesejados usando opções como --delete_residues, e o arquivo final de receptor deve estar com hidrogênios adequados.`,
      `Tutorial 2 — Definir caixa de busca e parâmetros do docking

No modo padrão com scoring do Vina, não é necessário pré-calcular mapas com autogrid4, porque o próprio Vina calcula internamente a grade. A busca pode ser definida com um arquivo TXT simples contendo centro e dimensões da caixa em Ångström.

# Criar arquivo de configuração da caixa
cat > 03_config/config.txt << 'EOF'
center_x = 10.000
center_y = 15.000
center_z = 20.000

size_x = 20.0
size_y = 20.0
size_z = 20.0
EOF

# Visualizar conteúdo
cat 03_config/config.txt

Se você já conhece as coordenadas do sítio ativo, basta preencher esse arquivo manualmente. Em fluxos guiados pela estrutura, o mk_prepare_receptor.py também pode gerar arquivos auxiliares da caixa quando usado com opções de box e visualização.

Exemplo alternativo, já gerando receptor e box no mesmo passo:
mk_prepare_receptor.py \
  -i 01_receptor/receptorH.pdb \
  -o 01_receptor/receptor \
  -p -v \
  --box_center 10.000 15.000 20.000 \
  --box_size 20 20 20`,
      `Tutorial 3 — Executar o docking e inspecionar poses e escores

A execução básica usa receptor PDBQT, ligante PDBQT e arquivo de configuração. A documentação mostra que exhaustiveness=8 é o padrão, enquanto valores mais altos, como 32, podem gerar resultados mais consistentes em sistemas mais difíceis.

vina \
  --receptor 01_receptor/receptor.pdbqt \
  --ligand 02_ligands/ligante.pdbqt \
  --config 03_config/config.txt \
  --exhaustiveness 32 \
  --out 05_results/ligante_out.pdbqt \
  --log 05_results/ligante.log

# Ler o log
cat 05_results/ligante.log

A saída do Vina normalmente traz uma tabela com modo, afinidade prevista (kcal/mol) e RMSD em relação ao melhor modo. O arquivo *_out.pdbqt contém as poses geradas. A documentação também recomenda exportar o resultado para SDF com mk_export.py, porque essa conversão preserva melhor ordens de ligação e cargas formais do que uma tentativa genérica por ferramentas que “adivinham” a química a partir do PDBQT.

# Converter resultado para SDF
mk_export.py 05_results/ligante_out.pdbqt -s 05_results/ligante_out.sdf`,
      `Tutorial 4 — Priorizar hits para redocking, refinamento ou dinâmica molecular

Depois do docking inicial, o padrão é priorizar compostos com base em:

• melhor afinidade prevista
• poses coerentes no sítio ativo
• interações com resíduos-chave
• consistência entre poses
• viabilidade para redocking, MM/GBSA ou dinâmica molecular

O Vina também aceita variações de scoring, como vinardo, e a documentação ressalta que scores de funções diferentes não devem ser comparados diretamente. Ou seja, use a mesma função de scoring ao comparar ligantes dentro de uma mesma triagem.

# Exemplo com Vinardo
vina \
  --receptor 01_receptor/receptor.pdbqt \
  --ligand 02_ligands/ligante.pdbqt \
  --config 03_config/config.txt \
  --scoring vinardo \
  --exhaustiveness 32 \
  --out 05_results/ligante_vinardo_out.pdbqt \
  --log 05_results/ligante_vinardo.log

Bloco curto para o site

AutoDock Vina — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/docking_vina
conda activate vina

mkdir -p 01_receptor 02_ligands 03_config 04_runs 05_results

mk_prepare_receptor.py -i 01_receptor/receptorH.pdb -o 01_receptor/receptor -p
mk_prepare_ligand.py -i 02_ligands/ligante.sdf -o 02_ligands/ligante.pdbqt

cat > 03_config/config.txt << 'EOF'
center_x = 10.000
center_y = 15.000
center_z = 20.000
size_x = 20.0
size_y = 20.0
size_z = 20.0
EOF

vina \
  --receptor 01_receptor/receptor.pdbqt \
  --ligand 02_ligands/ligante.pdbqt \
  --config 03_config/config.txt \
  --exhaustiveness 32 \
  --out 05_results/ligante_out.pdbqt \
  --log 05_results/ligante.log

mk_export.py 05_results/ligante_out.pdbqt -s 05_results/ligante_out.sdf`,
    ],
  },
  {
    id: "gromacs",
    name: "GROMACS",
    category: "Dinâmica molecular",
    summary: "Suite de alto desempenho para dinâmica molecular de proteínas, ligantes, membranas e sistemas biomoleculares complexos.",
    applications: [
      "Simulação de estabilidade estrutural",
      "Análise de RMSD, RMSF e interações",
      "Refinamento pós-docking",
    ],
    tutorial: [
      `0) Entrar no servidor

Após autorização do seu usuário institucional, entre no servidor via SSH.

No seu PC:
ssh usuario.udesc@192.168.1.7

Depois entre na pasta do projeto:
cd CAMINHO_DO_PROJETO`,
      `1) Preparar o sistema (topologia) — pdb2gmx

Objetivo: escolher force field, gerar topologia e uma estrutura corrigida.

gmx pdb2gmx \
  -f input.pdb \
  -o processed.gro \
  -p topol.top \
  -water tip3p

Saídas importantes: processed.gro, topol.top, arquivos .itp e posre.itp.`,
      `2) Definir a caixa — editconf

Objetivo: colocar o sistema numa caixa com distância até as bordas.

gmx editconf \
  -f processed.gro \
  -o newbox.gro \
  -c -d 1.0 \
  -bt dodecahedron`,
      `3) Solvatar — solvate

Objetivo: preencher a caixa com água e atualizar o topol.top.

gmx solvate \
  -cp newbox.gro \
  -cs spc216.gro \
  -o solv.gro \
  -p topol.top`,
      `4) Adicionar íons — grompp + genion

Objetivo: neutralizar carga e ajustar sal.

Criar um .tpr temporário:
gmx grompp \
  -f ions.mdp \
  -c solv.gro \
  -p topol.top \
  -o ions.tpr

Inserir íons:
gmx genion \
  -s ions.tpr \
  -o solv_ions.gro \
  -p topol.top \
  -pname NA \
  -nname CL \
  -neutral \
  -conc 0.15

Na escolha interativa, normalmente selecione o grupo SOL.`,
      `5) Minimização de energia (EM)

Objetivo: remover colisões e contatos ruins.

gmx grompp \
  -f em.mdp \
  -c solv_ions.gro \
  -p topol.top \
  -o em.tpr

gmx mdrun -deffnm em

Saídas: em.gro, em.edr, em.log.`,
      `6) Equilíbrio NVT

Objetivo: estabilizar a temperatura com volume fixo.

gmx grompp \
  -f nvt.mdp \
  -c em.gro \
  -r em.gro \
  -p topol.top \
  -o nvt.tpr

gmx mdrun -deffnm nvt

Saídas: nvt.gro, nvt.cpt, nvt.edr, nvt.log.`,
      `7) Equilíbrio NPT

Objetivo: estabilizar pressão e densidade.

gmx grompp \
  -f npt.mdp \
  -c nvt.gro \
  -r nvt.gro \
  -t nvt.cpt \
  -p topol.top \
  -o npt.tpr

gmx mdrun -deffnm npt

Saídas: npt.gro, npt.cpt, npt.edr, npt.log.`,
      `8) Produção MD com GPU

Gerar o .tpr de produção:
gmx grompp \
  -f md.mdp \
  -c npt.gro \
  -t npt.cpt \
  -p topol.top \
  -o md_prod2.tpr

Configurar ambiente:
export TMPDIR=$HOME/tmp
export CUDA_VISIBLE_DEVICES=0
export OMP_NUM_THREADS=8
unset OMP_PLACES OMP_PROC_BIND

Rodar:
gmx mdrun \
  -deffnm md_prod2 \
  -s md_prod2.tpr \
  -noappend -v \
  -nb gpu -pme gpu -bonded gpu -update gpu \
  -pin on

Observe no output: PP:0, PME:0 e performance em ns/day.`,
      `9) Pausar e retomar por checkpoint

Para pausar com segurança, pressione Ctrl+C uma vez e aguarde o checkpoint ser escrito.

Verificar checkpoint:
ls -lt md_prod2.cpt md_prod2_prev.cpt | head

Retomar:
gmx mdrun \
  -deffnm md_prod2 \
  -s md_prod2.tpr \
  -cpi md_prod2.cpt \
  -noappend -v \
  -nb gpu -pme gpu -bonded gpu -update gpu \
  -pin on

Se necessário, use md_prod2_prev.cpt.`,
      `10) Monitorar durante o run

Ver log em tempo real:
tail -f md_prod2.part*.log

Ver GPU:
nvidia-smi`,
      `11) Entender os arquivos gerados

.mdp = parâmetros da etapa
.tpr = entrada compilada do run
.cpt = checkpoint
.xtc = trajetória
.edr = energias
.log = log detalhado
part000X.* = segmentos quando usa -noappend`,
    ],
  },
  {
    id: "gnina",
    name: "Gnina",
    category: "Docking com redes neurais",
    summary:
      "Ferramenta de docking que integra scoring clássico com avaliação por redes neurais convolucionais (CNNs), sendo muito útil para redocking, priorização refinada de ligantes e comparação com métodos empíricos tradicionais.",
    applications: [
      "Redocking com scoring avançado",
      "Priorização de ligantes",
      "Comparação com AutoDock Vina",
      "Rescoring de poses já geradas",
    ],
    tutorial: [
      `Tutorial 1 — Preparar proteína e ligantes para o docking

No GNINA, o fluxo costuma ser mais direto que no Vina porque ele aceita formatos usuais como PDB, SDF, MOL e versões compactadas, via Open Babel. Para workflows comuns de redocking e docking orientado ao sítio, você pode trabalhar diretamente com receptor em PDB e ligante em SDF, sem precisar converter tudo para PDBQT antes.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar na pasta do projeto
cd ~/gnina_docking

# 3) Ativar ambiente
conda activate gnina

# 4) Conferir instalação
gnina --help | head

# 5) Organizar diretórios
mkdir -p 01_receptor 02_ligands 03_reference 04_runs 05_results

# Exemplo de arquivos
# 01_receptor/receptor.pdb
# 02_ligands/ligante.sdf
# 03_reference/ligante_referencia.sdf

Se o receptor estiver muito “sujo”, o ideal é que ele já entre no GNINA previamente tratado, com água, cofatores irrelevantes ou ligantes antigos removidos conforme o objetivo do docking. Para o uso padrão do programa, o comando central sempre combina um receptor, um ligante e uma definição do espaço de busca.`,
      `Tutorial 2 — Configurar a caixa de busca e o modo CNN scoring

O GNINA permite definir a região de busca de duas formas principais: por caixa cartesiana manual (--center_x, --center_y, --center_z, --size_x, --size_y, --size_z) ou por autobox, usando um ligante de referência com --autobox_ligand. O parâmetro --autobox_add adiciona buffer ao redor da caixa, com padrão de +4 Å em cada lado, e o programa pode ainda expandir a caixa automaticamente para permitir rotação adequada do ligante.

Opção A — autobox com ligante de referência
gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --autobox_add 4 \
  --cnn_scoring rescore \
  --exhaustiveness 16 \
  -o 05_results/ligante_gnina.sdf \
  --log 05_results/ligante_gnina.log

Opção B — caixa manual
gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --center_x 10.0 \
  --center_y 15.0 \
  --center_z 20.0 \
  --size_x 20 \
  --size_y 20 \
  --size_z 20 \
  --cnn_scoring rescore \
  --exhaustiveness 16 \
  -o 05_results/ligante_gnina_box.sdf \
  --log 05_results/ligante_gnina_box.log

Nos parâmetros de CNN, o GNINA aceita none, rescore (padrão), refinement, metrorescore, metrorefine e all. Na documentação oficial, refinement é descrito como aproximadamente 10 vezes mais lento que o padrão rescore, enquanto all pode ser cerca de 1000 vezes mais lento.`,
      `Tutorial 3 — Executar o docking com avaliação por redes neurais

O uso mais prático para priorização refinada costuma ser o --cnn_scoring rescore, porque mantém o docking viável em tempo de execução e acrescenta avaliação CNN no ranqueamento final. Para um redocking mais pesado e refinado, você pode usar --cnn_scoring refinement.

Docking padrão com CNN rescore
gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --autobox_add 4 \
  --cnn_scoring rescore \
  --exhaustiveness 16 \
  --num_modes 9 \
  -o 05_results/ligante_rescore.sdf \
  --log 05_results/ligante_rescore.log

Docking com refinamento CNN
gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --autobox_add 4 \
  --cnn_scoring refinement \
  --exhaustiveness 16 \
  --num_modes 9 \
  -o 05_results/ligante_refinement.sdf \
  --log 05_results/ligante_refinement.log

Docking apenas com scoring clássico, sem CNN

Isso é útil para comparação direta com abordagem empírica tradicional no mesmo programa.

gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --autobox_add 4 \
  --scoring vina \
  --cnn_scoring none \
  --exhaustiveness 16 \
  -o 05_results/ligante_vina_like.sdf \
  --log 05_results/ligante_vina_like.log

O GNINA também oferece --score_only para apenas pontuar uma pose já fornecida e --minimize para minimizar e pontuar ligantes já posicionados no sítio. Isso é especialmente útil em fluxos de rescoring ou checagem de poses vindas do Vina.

# Apenas pontuar pose já existente
gnina \
  -r 01_receptor/receptor.pdb \
  -l 05_results/ligante_rescore.sdf \
  --score_only \
  --autobox_ligand 03_reference/ligante_referencia.sdf

# Minimizar e reavaliar pose já existente
gnina \
  -r 01_receptor/receptor.pdb \
  -l 05_results/ligante_rescore.sdf \
  --minimize \
  -o 05_results/ligante_minimized.sdf`,
      `Tutorial 4 — Comparar escores clássicos e escores CNN para seleção final

Na saída do GNINA, os resultados podem ser ordenados por CNNscore (padrão), CNNaffinity ou Energy usando --pose_sort_order. O código-fonte oficial expõe exatamente essas três opções de ordenação.

gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --cnn_scoring rescore \
  --pose_sort_order CNNscore \
  -o 05_results/ligante_sorted_cnnscore.sdf

Pela documentação de desenvolvedores e esclarecimentos do projeto, a interpretação geral é:

• affinity / minimizedAffinity: energia em kcal/mol, em que valores mais negativos tendem a indicar melhor encaixe energético
• CNNscore: probabilidade prevista de a pose ser “boa”
• CNNaffinity: predição de afinidade em escala pK, em que valores maiores são melhores

Na prática, para seleção final, uma estratégia equilibrada é priorizar compostos que mostrem ao mesmo tempo: energia favorável, CNNscore alto e CNNaffinity alto. Isso é uma inferência operacional razoável a partir do significado dessas métricas e do comportamento padrão de ordenação do GNINA.

Bloco curto para o site

Gnina — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/gnina_docking
conda activate gnina

mkdir -p 01_receptor 02_ligands 03_reference 04_runs 05_results

gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --autobox_add 4 \
  --cnn_scoring rescore \
  --exhaustiveness 16 \
  --num_modes 9 \
  -o 05_results/ligante_gnina.sdf \
  --log 05_results/ligante_gnina.log

gnina \
  -r 01_receptor/receptor.pdb \
  -l 02_ligands/ligante.sdf \
  --autobox_ligand 03_reference/ligante_referencia.sdf \
  --scoring vina \
  --cnn_scoring none \
  --exhaustiveness 16 \
  -o 05_results/ligante_vina_like.sdf \
  --log 05_results/ligante_vina_like.log

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com GNINA envolve organizar os arquivos do receptor e dos ligantes, definir o espaço de busca por autobox ou caixa manual, executar o docking com cnn_scoring apropriado e comparar as poses finais combinando energia clássica e métricas CNN. O modo padrão rescore costuma ser o melhor equilíbrio entre custo computacional e refinamento, enquanto refinement e all aumentam bastante o tempo de execução.`,
    ],
  },
  {
    id: "kraken2",
    name: "Kraken 2",
    category: "Taxonomia metagenômica",
    summary: "Classificador taxonômico ultrarrápido baseado em k-mers para dados shotgun e identificação de composição microbiana.",
    applications: [
      "Classificação taxonômica em metagenômica shotgun",
      "Perfis microbianos em larga escala",
      "Rastreamento de organismos em amostras complexas",
      "Geração de relatórios para comparação entre amostras",
    ],
    tutorial: [
      `Tutorial 1 — Selecionar ou construir a base de referência taxonômica

O primeiro passo é definir qual base será usada. Para análises shotgun gerais, a base padrão do Kraken 2 é o caminho mais direto. O fluxo oficial também permite bases customizadas e bases especiais, incluindo SILVA, RDP, Greengenes e GTDB. A base padrão baixa taxonomia do NCBI e bibliotecas RefSeq de bactérias, archaea e vírus, além de humano e UniVec_Core; durante a construção, ela pode exigir cerca de 100 GB de disco.

# Criar base padrão
kraken2-build --standard --threads 24 --db ~/db/kraken2_standard

# Após a construção, remover arquivos intermediários
kraken2-build --clean --db ~/db/kraken2_standard

Opção customizada
Útil quando você quer restringir a base a grupos específicos ou adicionar seus próprios genomas.

# 1) Baixar taxonomia
kraken2-build --download-taxonomy --db ~/db/kraken2_custom

# 2) Baixar bibliotecas desejadas
kraken2-build --download-library bacteria --db ~/db/kraken2_custom
kraken2-build --download-library archaea  --db ~/db/kraken2_custom
kraken2-build --download-library viral    --db ~/db/kraken2_custom

# 3) Construir a base
kraken2-build --build --threads 24 --db ~/db/kraken2_custom

# 4) Limpar intermediários
kraken2-build --clean --db ~/db/kraken2_custom

Esses são os comandos oficiais para construção de bases padrão e customizadas. O manual também informa que dustmasker/segmasker são usados no mascaramento de sequências de baixa complexidade durante a montagem da base.`,
      `Tutorial 2 — Executar o classificador sobre leituras brutas ou filtradas

Com a base pronta, o Kraken 2 pode ser executado diretamente sobre FASTQ simples ou pareados. Para paired-end, usa-se --paired; para ambientes com RAM limitada, --memory-mapping evita carregar toda a base em memória. O relatório agregado é gerado com --report, e --use-names imprime nomes científicos em vez de apenas taxids.

# Exemplo para paired-end
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --use-names \
  --report results/sample01.report \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

# Exemplo para single-end
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --use-names \
  --report results/sample02.report \
  --output results/sample02.kraken \
  reads/sample02.fastq.gz

# Exemplo em ambiente com pouca RAM
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --memory-mapping \
  --paired \
  --report results/sample03.report \
  --output results/sample03.kraken \
  reads/sample03_R1.fastq.gz reads/sample03_R2.fastq.gz

O parâmetro --confidence também pode ser incluído quando se deseja tornar a classificação mais conservadora; o manual define esse limiar no intervalo de 0 a 1.`,
      `Tutorial 3 — Gerar relatórios taxonômicos resumidos

O arquivo *.report resume a composição taxonômica por clado. No formato padrão, cada linha inclui: porcentagem coberta pelo clado, número de fragmentos no clado, número de fragmentos atribuídos diretamente ao táxon, código de rank, taxid NCBI e nome científico indentado. O Kraken 2 também oferece o modo --use-mpa-style, que gera uma saída em estilo MetaPhlAn.

# Relatório padrão
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --report results/sample01.report \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

# Relatório em formato MPA-style
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --use-mpa-style \
  --report results/sample01.mpa \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

# Relatório incluindo táxons com contagem zero
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --report-zero-counts \
  --report results/sample01.full.report \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

Quando o objetivo é comparar amostras, o manual recomenda ordenar os relatórios pelo taxid (sort -k5,5n) para manter consistência entre arquivos.

sort -k5,5n results/sample01.report > results/sample01.sorted.report`,
      `Tutorial 4 — Exportar resultados para visualização e comparação entre amostras

Depois da classificação, você pode preparar saídas para gráficos, tabelas comparativas e integração com R/Python. O caminho mais simples é trabalhar com os arquivos *.report ordenados por taxid, ou usar --use-mpa-style para gerar uma saída mais amigável a ferramentas downstream. O manual do Kraken 2 descreve ambos os formatos como saídas amostrais oficiais.

# Ordenar todos os relatórios para manter o mesmo padrão entre amostras
mkdir -p results/sorted_reports

for f in results/*.report; do
  base=$(basename "$f" .report)
  sort -k5,5n "$f" > "results/sorted_reports/\${base}.sorted.report"
done

# Extrair apenas gêneros e espécies do relatório padrão
awk '$4=="G" || $4=="S"' results/sample01.sorted.report > results/sample01.genus_species.report

# Selecionar táxons mais abundantes
sort -nrk1 results/sample01.report | head -20 > results/sample01.top20.report

# Exportar em MPA-style para integração downstream
kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --use-mpa-style \
  --report results/sample01.mpa \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

Esse fluxo funciona bem para gerar matrizes de abundância, gráficos de barras empilhadas, heatmaps taxonômicos e comparações entre grupos experimentais a partir dos relatórios produzidos pelo Kraken 2. A compatibilização por taxid e o formato MPA-style são os dois pontos mais úteis para padronizar essa etapa.`,
    ],
  },
  {
    id: "bracken",
    name: "Bracken",
    category: "Reestimativa de abundância taxonômica",
    summary: "Ferramenta complementar ao Kraken 2 para refinar abundâncias em dados shotgun e melhorar a comparação entre amostras.",
    applications: [
      "Reestimativa de abundância em metagenômica shotgun",
      "Refinamento de perfis taxonômicos após Kraken 2",
      "Comparação mais robusta entre amostras e grupos experimentais",
      "Geração de tabelas finais para visualização downstream",
    ],
    tutorial: [
      `Tutorial 1 — Gerar os arquivos auxiliares do Bracken a partir da base do Kraken 2

O Bracken precisa que a base do Kraken 2 já esteja construída e, além disso, requer um arquivo de distribuição específico para o comprimento de leitura usado na amostra. O script oficial para isso é bracken-build. Para Kraken 2, o valor padrão de k-mer é 35. Se você trabalhar com mais de um tamanho de leitura, essa etapa deve ser repetida para cada read length.

# Exemplo: base Kraken 2 já pronta
# Leituras de 150 pb
bracken-build \
  -d ~/db/kraken2_standard \
  -t 24 \
  -k 35 \
  -l 150

Parâmetros principais

-d = diretório da base do Kraken 2
-t = número de threads
-k = tamanho do k-mer da base
-l = tamanho das leituras da amostra

Se o Kraken 2 não estiver no PATH, também é possível apontar o diretório da instalação com -x e especificar o tipo com -y kraken2.

bracken-build \
  -d ~/db/kraken2_standard \
  -t 24 \
  -k 35 \
  -l 150 \
  -x /opt/kraken2 \
  -y kraken2`,
      `Tutorial 2 — Executar o Kraken 2 com relatório no formato correto

Antes de rodar o Bracken, é necessário executar o Kraken 2 gerando um arquivo report no formato padrão. Isso é importante porque o Bracken não aceita relatórios mpa-style.

kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --paired \
  --use-names \
  --report results/sample01.kreport \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz

Para ambiente com RAM limitada, o Kraken 2 permite --memory-mapping, evitando carregar toda a base na RAM do processo.

kraken2 \
  --db ~/db/kraken2_standard \
  --threads 24 \
  --memory-mapping \
  --paired \
  --report results/sample01.kreport \
  --output results/sample01.kraken \
  reads/sample01_R1.fastq.gz reads/sample01_R2.fastq.gz`,
      `Tutorial 3 — Rodar o Bracken para estimar abundâncias por nível taxonômico

Com o .kreport do Kraken 2 e a distribuição gerada no passo anterior, o Bracken pode estimar abundância em espécie, gênero ou níveis acima.

# Estimativa em nível de espécie
bracken \
  -d ~/db/kraken2_standard \
  -i results/sample01.kreport \
  -o results/sample01_species.bracken \
  -r 150 \
  -l S \
  -t 10

# Estimativa em nível de gênero
bracken \
  -d ~/db/kraken2_standard \
  -i results/sample01.kreport \
  -o results/sample01_genus.bracken \
  -r 150 \
  -l G \
  -t 10

Parâmetros principais

-i = relatório padrão do Kraken 2
-o = arquivo de saída do Bracken
-r = comprimento da leitura
-l = nível taxonômico (S, G, etc.)
-t = limiar mínimo de reads para reportar`,
      `Tutorial 4 — Exportar tabelas finais para visualização e comparação entre amostras

Os arquivos .bracken podem ser usados para gerar matrizes comparativas entre amostras, focando em espécie ou gênero. Uma abordagem simples é extrair as colunas de interesse e consolidar os resultados em tabelas para R, Python ou planilhas.

# Visualizar as primeiras linhas
head results/sample01_species.bracken

# Extrair táxon e abundância estimada
cut -f1,6,7 results/sample01_species.bracken > results/sample01_species_summary.tsv

# Rodar em lote para várias amostras
mkdir -p results/bracken_species

for rep in results/*.kreport; do
  base=$(basename "$rep" .kreport)
  bracken \
    -d ~/db/kraken2_standard \
    -i "$rep" \
    -o "results/bracken_species/\${base}.species.bracken" \
    -r 150 \
    -l S \
    -t 10
done

Esse fluxo funciona bem para gerar matrizes de abundância, gráficos de barras empilhadas, heatmaps taxonômicos e comparações entre grupos experimentais a partir dos relatórios do Kraken 2 refinados pelo Bracken.`,
    ],
  },
  {
    id: "mothur",
    name: "Mothur",
    category: "Amplicons 16S",
    summary: "Ferramenta clássica para processamento de dados de amplicon 16S rRNA, muito usada em pipelines de curadoria, clustering em OTUs, geração de tabelas de abundância e cálculo de diversidade.",
    applications: [
      "Processamento de 16S rRNA",
      "Análise de diversidade alfa e beta",
      "Curadoria de comunidades microbianas",
      "Geração de OTUs e tabelas .shared para análise ecológica",
    ],
    tutorial: [
      `Tutorial 1 — Importar e organizar leituras de amplicons

No fluxo oficial, o Mothur começa organizando os pares de FASTQ com make.file e depois une as leituras forward/reverse com make.contigs. O make.file gera o arquivo stability.files, e o make.contigs produz o FASTA montado, a count_table e o relatório de montagem, que servem de base para o restante do pipeline. O próprio projeto recomenda trabalhar com count files, porque elas também carregam informação de grupos/amostras e são preferidas em relação ao par name/group em várias etapas.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar na pasta do projeto
cd ~/mothur_16s

# 3) Ativar ambiente
conda activate mothur

# 4) Organizar diretórios
mkdir -p raw refs results

# 5) Gerar o arquivo de pares de leitura
mothur "#make.file(inputdir=raw, type=fastq, prefix=stability)"

# 6) Montar contigs
mothur "#make.contigs(file=stability.files, processors=16)"

# 7) Inspecionar o resultado
mothur "#summary.seqs(fasta=stability.trim.contigs.fasta, count=stability.contigs.count_table)"

Depois da montagem, a triagem inicial costuma ser feita com screen.seqs, removendo leituras com bases ambíguas, comprimento incompatível e homopolímeros excessivos. No SOP MiSeq, um exemplo prático usa maxambig=0, maxlength=275 e maxhomop=8 para curadoria inicial de amplicons da região V4.

mothur "#screen.seqs(fasta=stability.trim.contigs.fasta, count=stability.contigs.count_table, maxambig=0, maxlength=275, maxhomop=8)"

mothur "#summary.seqs(fasta=current, count=current)"`,
      `Tutorial 2 — Executar filtragem, alinhamento e remoção de quimeras

Após a limpeza inicial, o fluxo típico faz dereplicação com unique.seqs, alinhamento contra uma referência com align.seqs, novo screen.seqs para manter apenas a região sobreposta desejada, filter.seqs para remover colunas sem informação e pre.cluster para reduzir ruído residual. O Mothur documenta que unique.seqs reduz redundância computacional, align.seqs alinha contra um template, filter.seqs remove colunas compostas apenas por gaps e pre.cluster é normalmente usado com a regra prática de cerca de 1 diferença por 100 bp.

# Dereplicação
mothur "#unique.seqs(fasta=stability.trim.contigs.good.fasta, count=stability.contigs.good.count_table)"

# Alinhamento contra referência
# Substitua pelo seu arquivo de referência, por exemplo uma referência SILVA recortada para a região alvo
mothur "#align.seqs(fasta=stability.trim.contigs.good.unique.fasta, reference=refs/silva_region.fasta)"

# Verificar coordenadas do alinhamento
mothur "#summary.seqs(fasta=stability.trim.contigs.good.unique.align, count=stability.trim.contigs.good.count_table)"

# Manter apenas a região alinhada correta
mothur "#screen.seqs(fasta=stability.trim.contigs.good.unique.align, count=stability.trim.contigs.good.count_table, start=1968, end=11550)"

# Remover colunas sem informação
mothur "#filter.seqs(fasta=stability.trim.contigs.good.unique.good.align, vertical=T, trump=.)"

# Dereplicar novamente após filtrar
mothur "#unique.seqs(fasta=stability.trim.contigs.good.unique.good.filter.fasta, count=stability.trim.contigs.good.good.count_table)"

# Pré-clusterização para reduzir erro residual
mothur "#pre.cluster(fasta=stability.trim.contigs.good.unique.good.filter.unique.fasta, count=stability.trim.contigs.good.unique.good.filter.count_table, diffs=2)"

A remoção de quimeras recomendada hoje passa por chimera.vsearch. A documentação mostra que ele pode trabalhar em modo de novo ou com referência; no SOP MiSeq, a prática mostrada é usar as sequências abundantes como referência implícita e ativar dereplicate=t, para evitar que uma sequência marcada como quimérica em uma amostra seja removida automaticamente de todas as outras. Depois disso, o pipeline segue com classificação taxonômica (classify.seqs) e remoção de linhagens indesejadas com remove.lineage, como cloroplasto, mitocôndria, arqueias, eucariotos ou “unknown”, conforme a base taxonômica usada.

# Remover quimeras
mothur "#chimera.vsearch(fasta=stability.trim.contigs.good.unique.good.filter.unique.precluster.fasta, count=stability.trim.contigs.good.unique.good.filter.unique.precluster.count_table, dereplicate=t)"

# Classificação taxonômica
mothur "#classify.seqs(fasta=current, count=current, reference=refs/trainset.fasta, taxonomy=refs/trainset.tax)"

# Remover linhagens indesejadas
mothur "#remove.lineage(fasta=current, count=current, taxonomy=current, taxon=Chloroplast-Mitochondria-unknown-Archaea-Eukaryota)"`,
      `Tutorial 3 — Gerar OTUs/ASVs e tabelas de abundância

Para OTUs, o fluxo nativo do Mothur segue com cálculo de distâncias e clustering. O comando cluster usa OptiClust como método padrão, e o cluster.split é uma alternativa útil quando o conjunto é grande e você quer dividir o problema por taxonomia antes de clusterizar. Depois, make.shared gera a matriz de abundância por amostra a partir do list e da count_table.

Opção A — OTUs clássicas
# Renomear o conjunto final para facilitar
mothur "#rename.file(fasta=current, count=current, taxonomy=current, prefix=final)"

# OTUs em dataset pequeno/médio
mothur "#dist.seqs(fasta=final.fasta, cutoff=0.03)"
mothur "#cluster(column=final.dist, count=final.count_table)"
mothur "#make.shared(list=final.opti_mcc.list, count=final.count_table, label=0.03)"
mothur "#classify.otu(list=final.opti_mcc.list, count=final.count_table, taxonomy=final.taxonomy, label=0.03)"

Opção B — cluster.split para datasets maiores
mothur "#cluster.split(fasta=final.fasta, count=final.count_table, taxonomy=final.taxonomy, taxlevel=4, cutoff=0.03)"
mothur "#make.shared(list=final.opti_mcc.list, count=final.count_table, label=0.03)"
mothur "#classify.otu(list=final.opti_mcc.list, count=final.count_table, taxonomy=final.taxonomy, label=0.03)"

Sobre ASVs, vale deixar o catálogo conceitualmente correto: o Mothur continua tendo fluxo fortemente OTU-cêntrico, mas a própria documentação de make.shared informa que make.shared(count=..., label=asv) cria uma .shared em que cada sequência representativa fica em sua própria unidade, explicitamente descrita como “o mesmo que gerar um shared file de ASVs”. Isso é útil quando você quer uma representação por variantes/representantes sem rodar clustering em 3%.

Opção C — shared “ASV-like” a partir da count table
mothur "#make.shared(count=final.count_table, label=asv)"`,
      `Tutorial 4 — Calcular diversidade e exportar matrizes para interpretação estatística

Depois de gerar a .shared, o Mothur oferece um conjunto amplo de métricas para diversidade alfa e beta. Para alfa diversidade, summary.single resume medidas por amostra; para beta diversidade, dist.shared gera matrizes de dissimilaridade entre amostras e tree.shared pode gerar árvores UPGMA a partir dessas distâncias. Para integração com outras plataformas estatísticas, make.biom exporta a .shared em formato BIOM e ainda aceita metadados e taxonomia consensual.

# Alfa diversidade
mothur "#summary.single(shared=final.opti_mcc.shared, calc=sobs-shannon-coverage, subsample=10000)"

# Beta diversidade
mothur "#dist.shared(shared=final.opti_mcc.shared, calc=thetayc-jclass, subsample=10000)"
mothur "#tree.shared(shared=final.opti_mcc.shared, calc=thetayc-jclass)"

# Resumo multiamostral
mothur "#summary.shared(shared=final.opti_mcc.shared, calc=sharedsobs-jclass-thetayc)"

# Exportar para BIOM
mothur "#make.biom(shared=final.opti_mcc.shared, constaxonomy=final.opti_mcc.0.03.cons.taxonomy, output=simple)"

Bloco curto para o site

Mothur — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/mothur_16s
conda activate mothur

mkdir -p raw refs results

mothur "#make.file(inputdir=raw, type=fastq, prefix=stability)"
mothur "#make.contigs(file=stability.files, processors=16)"
mothur "#screen.seqs(fasta=stability.trim.contigs.fasta, count=stability.contigs.count_table, maxambig=0, maxlength=275, maxhomop=8)"
mothur "#unique.seqs(fasta=stability.trim.contigs.good.fasta, count=stability.contigs.good.count_table)"
mothur "#align.seqs(fasta=stability.trim.contigs.good.unique.fasta, reference=refs/silva_region.fasta)"
mothur "#screen.seqs(fasta=stability.trim.contigs.good.unique.align, count=stability.trim.contigs.good.count_table, start=1968, end=11550)"
mothur "#filter.seqs(fasta=stability.trim.contigs.good.unique.good.align, vertical=T, trump=.)"
mothur "#unique.seqs(fasta=stability.trim.contigs.good.unique.good.filter.fasta, count=stability.trim.contigs.good.good.count_table)"
mothur "#pre.cluster(fasta=stability.trim.contigs.good.unique.good.filter.unique.fasta, count=stability.trim.contigs.good.unique.good.filter.count_table, diffs=2)"
mothur "#chimera.vsearch(fasta=stability.trim.contigs.good.unique.good.filter.unique.precluster.fasta, count=stability.trim.contigs.good.unique.good.filter.unique.precluster.count_table, dereplicate=t)"
mothur "#classify.seqs(fasta=current, count=current, reference=refs/trainset.fasta, taxonomy=refs/trainset.tax)"
mothur "#remove.lineage(fasta=current, count=current, taxonomy=current, taxon=Chloroplast-Mitochondria-unknown-Archaea-Eukaryota)"
mothur "#rename.file(fasta=current, count=current, taxonomy=current, prefix=final)"
mothur "#dist.seqs(fasta=final.fasta, cutoff=0.03)"
mothur "#cluster(column=final.dist, count=final.count_table)"
mothur "#make.shared(list=final.opti_mcc.list, count=final.count_table, label=0.03)"
mothur "#summary.single(shared=final.opti_mcc.shared, calc=sobs-shannon-coverage)"
mothur "#dist.shared(shared=final.opti_mcc.shared, calc=thetayc-jclass)"
mothur "#make.biom(shared=final.opti_mcc.shared, output=simple)"

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com Mothur envolve organizar os FASTQs, montar os contigs, filtrar leituras ruins, dereplicar, alinhar contra uma referência, remover colunas sem informação, reduzir ruído com pre.cluster, detectar quimeras com chimera.vsearch, classificar taxonomicamente e remover linhagens indesejadas. A partir do conjunto final, o pipeline pode seguir por OTUs com cluster/cluster.split e make.shared, ou por uma representação tipo ASV com make.shared(count=..., label=asv), finalizando com métricas de alfa/beta diversidade e exportação BIOM para análise estatística downstream.`,
    ],
  },
  {
    id: "qiime2",
    name: "QIIME 2",
    category: "Metagenômica e microbioma",
    summary: "Plataforma modular muito usada para análise de microbioma por amplicons, especialmente em fluxos com DADA2/Deblur, geração de ASVs, taxonomia, filogenia e diversidade alfa/beta.",
    applications: [
      "Processamento de 16S rRNA",
      "Inferência de ASVs e tabelas de abundância",
      "Taxonomia e barplots interativos",
      "Análise de diversidade alfa e beta",
      "Exportação para análise estatística externa",
    ],
    tutorial: [
      `Tutorial 1 — Importar e organizar leituras de amplicons

Para dados demultiplexados, a documentação do QIIME 2 recomenda fortemente usar fastq manifest. Para paired-end modernos, o formato mais comum é PairedEndFastqManifestPhred33V2, gerando um artefato SampleData[PairedEndSequencesWithQuality]. Depois da importação, o passo padrão é resumir as leituras com qiime demux summarize, porque é isso que orienta a escolha de truncagem e trimming no DADA2.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do projeto
cd ~/qiime2_amplicon

# 3) Ativar ambiente
conda activate qiime2-amplicon

# 4) Organizar pastas
mkdir -p raw metadata results exports refs

# 5) Exemplo de manifesto paired-end
cat > metadata/fq-manifest.tsv << 'EOF'
sample-id	forward-absolute-filepath	reverse-absolute-filepath
S1	$PWD/raw/S1_R1.fastq.gz	$PWD/raw/S1_R2.fastq.gz
S2	$PWD/raw/S2_R1.fastq.gz	$PWD/raw/S2_R2.fastq.gz
EOF

# 6) Importar leituras paired-end
qiime tools import \
  --type 'SampleData[PairedEndSequencesWithQuality]' \
  --input-path metadata/fq-manifest.tsv \
  --output-path demux.qza \
  --input-format PairedEndFastqManifestPhred33V2

# 7) Resumir qualidade
qiime demux summarize \
  --i-data demux.qza \
  --o-visualization demux.qzv

# 8) (Opcional) Validar metadados
qiime metadata tabulate \
  --m-input-file metadata/sample-metadata.tsv \
  --o-visualization sample-metadata.qzv

O ponto prático aqui é: olhar o demux.qzv antes de rodar o denoising. O QIIME 2 usa esse resumo para ajudar a decidir --p-trunc-len-f, --p-trunc-len-r, --p-trim-left-f e --p-trim-left-r.`,
      `Tutorial 2 — Executar remoção de primers, filtragem e denoising

No fluxo atual, se houver primers/adaptadores ou outras sequências não biológicas, a recomendação é removê-los com q2-cutadapt. Depois disso, o caminho mais comum é usar DADA2, que já faz quality filtering, denoising, remoção de quimeras e, no caso de paired-end, também a junção dos pares. A documentação também destaca que, se você vai usar denoise-paired, não precisa juntar os reads antes, porque essa junção já ocorre dentro do próprio DADA2.

Opção A — remover primers/adaptadores com cutadapt
qiime cutadapt trim-paired \
  --i-demultiplexed-sequences demux.qza \
  --p-front-f CCTACGGGNGGCWGCAG \
  --p-front-r GACTACHVGGGTATCTAATCC \
  --o-trimmed-sequences demux-trimmed.qza \
  --verbose

qiime demux summarize \
  --i-data demux-trimmed.qza \
  --o-visualization demux-trimmed.qzv

Opção B — denoising paired-end com DADA2
qiime dada2 denoise-paired \
  --i-demultiplexed-seqs demux-trimmed.qza \
  --p-trim-left-f 0 \
  --p-trim-left-r 0 \
  --p-trunc-len-f 250 \
  --p-trunc-len-r 220 \
  --p-n-threads 16 \
  --o-table table.qza \
  --o-representative-sequences rep-seqs.qza \
  --o-denoising-stats denoising-stats.qza

Se você não precisar do cutadapt, pode usar demux.qza direto no DADA2. O resultado principal desse passo é um FeatureTable[Frequency] com abundâncias por amostra e um FeatureData[Sequence] com as sequências representativas, que no fluxo ASV correspondem às variantes inferidas pelo denoiser.`,
      `Tutorial 3 — Gerar ASVs e tabelas de abundância

No QIIME 2 atual, o fluxo mais natural é ASV-based. Depois do DADA2, o padrão é resumir a tabela, inspecionar as sequências representativas e, quando necessário, seguir para taxonomia. A documentação atual também mantém OTU clustering como opção possível via q2-vsearch, mas trata clustering como abordagem de resolução mais baixa do que ASVs e não como escolha padrão.

ASVs: resumir tabela e sequências
qiime feature-table summarize \
  --i-table table.qza \
  --m-metadata-file metadata/sample-metadata.tsv \
  --o-summary table.qzv

qiime feature-table tabulate-seqs \
  --i-data rep-seqs.qza \
  --o-visualization rep-seqs.qzv

qiime metadata tabulate \
  --m-input-file denoising-stats.qza \
  --o-visualization denoising-stats.qzv

Taxonomia com classificador treinado

A documentação do tutorial oficial usa feature-classifier classify-sklearn com um classificador Naive Bayes pré-treinado. Depois disso, qiime taxa barplot gera os gráficos interativos da composição taxonômica por amostra.

qiime feature-classifier classify-sklearn \
  --i-classifier refs/classifier.qza \
  --i-reads rep-seqs.qza \
  --o-classification taxonomy.qza

qiime metadata tabulate \
  --m-input-file taxonomy.qza \
  --o-visualization taxonomy.qzv

qiime taxa barplot \
  --i-table table.qza \
  --i-taxonomy taxonomy.qza \
  --m-metadata-file metadata/sample-metadata.tsv \
  --o-visualization taxa-bar-plots.qzv

OTUs — opcional

Se você realmente quiser um fluxo por OTUs dentro do QIIME 2, a documentação atual mostra clustering via q2-vsearch, incluindo open-reference clustering. Isso gera uma nova otu-table.qza e otu-seqs.qza que podem ser usadas nos passos downstream, mas o próprio material do QIIME 2 ressalta que clustering tende a produzir features de resolução mais baixa do que denoising/ASVs.

qiime vsearch cluster-features-open-reference \
  --i-table table.qza \
  --i-sequences rep-seqs.qza \
  --i-reference-sequences refs/reference-seqs.qza \
  --p-perc-identity 0.85 \
  --o-clustered-table otu-table.qza \
  --o-clustered-sequences otu-seqs.qza \
  --o-new-reference-sequences new-reference-seqs.qza`,
      `Tutorial 4 — Calcular diversidade e exportar matrizes para interpretação estatística

Para diversidade filogenética, o QIIME 2 primeiro precisa de uma árvore. O pipeline recomendado é phylogeny align-to-tree-mafft-fasttree, que alinha as sequências com MAFFT, mascara regiões muito variáveis, constrói a árvore com FastTree e faz o midpoint rooting no final. Depois, o diversity core-metrics-phylogenetic rarefaz a tabela para uma profundidade escolhida pelo usuário e calcula métricas alfa e beta, incluindo Shannon, Observed Features, Faith PD, Evenness, Jaccard, Bray-Curtis, weighted UniFrac e unweighted UniFrac.

# 1) Gerar árvore filogenética
qiime phylogeny align-to-tree-mafft-fasttree \
  --i-sequences rep-seqs.qza \
  --o-alignment aligned-rep-seqs.qza \
  --o-masked-alignment masked-aligned-rep-seqs.qza \
  --o-tree unrooted-tree.qza \
  --o-rooted-tree rooted-tree.qza

# 2) Rarefação para escolher profundidade máxima
qiime diversity alpha-rarefaction \
  --i-table table.qza \
  --i-phylogeny rooted-tree.qza \
  --p-max-depth 4000 \
  --m-metadata-file metadata/sample-metadata.tsv \
  --o-visualization alpha-rarefaction.qzv

# 3) Métricas centrais de diversidade
qiime diversity core-metrics-phylogenetic \
  --i-phylogeny rooted-tree.qza \
  --i-table table.qza \
  --p-sampling-depth 1103 \
  --m-metadata-file metadata/sample-metadata.tsv \
  --output-dir diversity-core-metrics-phylogenetic

A escolha de --p-sampling-depth deve ser baseada na inspeção do table.qzv: o objetivo é reter o maior número possível de sequências por amostra sem perder amostras demais por baixa profundidade. Esse é um dos pontos centrais do pipeline de diversidade no QIIME 2.

Para análises estatísticas fora do QIIME 2, o caminho mais prático é exportar a tabela, a taxonomia, a árvore e outras saídas com qiime tools export. Isso facilita integração com R, Python, phyloseq, vegan e outras ferramentas downstream.

mkdir -p exports/table exports/taxonomy exports/tree

qiime tools export \
  --input-path table.qza \
  --output-path exports/table

qiime tools export \
  --input-path taxonomy.qza \
  --output-path exports/taxonomy

qiime tools export \
  --input-path rooted-tree.qza \
  --output-path exports/tree

Bloco curto para o site

QIIME 2 — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/qiime2_amplicon
conda activate qiime2-amplicon

mkdir -p raw metadata results exports refs

qiime tools import \
  --type 'SampleData[PairedEndSequencesWithQuality]' \
  --input-path metadata/fq-manifest.tsv \
  --output-path demux.qza \
  --input-format PairedEndFastqManifestPhred33V2

qiime demux summarize \
  --i-data demux.qza \
  --o-visualization demux.qzv

qiime cutadapt trim-paired \
  --i-demultiplexed-sequences demux.qza \
  --p-front-f CCTACGGGNGGCWGCAG \
  --p-front-r GACTACHVGGGTATCTAATCC \
  --o-trimmed-sequences demux-trimmed.qza \
  --verbose

qiime dada2 denoise-paired \
  --i-demultiplexed-seqs demux-trimmed.qza \
  --p-trim-left-f 0 \
  --p-trim-left-r 0 \
  --p-trunc-len-f 250 \
  --p-trunc-len-r 220 \
  --p-n-threads 16 \
  --o-table table.qza \
  --o-representative-sequences rep-seqs.qza \
  --o-denoising-stats denoising-stats.qza

qiime feature-table summarize \
  --i-table table.qza \
  --m-metadata-file metadata/sample-metadata.tsv \
  --o-summary table.qzv

qiime feature-table tabulate-seqs \
  --i-data rep-seqs.qza \
  --o-visualization rep-seqs.qzv

qiime feature-classifier classify-sklearn \
  --i-classifier refs/classifier.qza \
  --i-reads rep-seqs.qza \
  --o-classification taxonomy.qza

qiime taxa barplot \
  --i-table table.qza \
  --i-taxonomy taxonomy.qza \
  --m-metadata-file metadata/sample-metadata.tsv \
  --o-visualization taxa-bar-plots.qzv

qiime phylogeny align-to-tree-mafft-fasttree \
  --i-sequences rep-seqs.qza \
  --o-alignment aligned-rep-seqs.qza \
  --o-masked-alignment masked-aligned-rep-seqs.qza \
  --o-tree unrooted-tree.qza \
  --o-rooted-tree rooted-tree.qza

qiime diversity core-metrics-phylogenetic \
  --i-phylogeny rooted-tree.qza \
  --i-table table.qza \
  --p-sampling-depth 1103 \
  --m-metadata-file metadata/sample-metadata.tsv \
  --output-dir diversity-core-metrics-phylogenetic

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com QIIME 2 envolve importar os FASTQs via manifesto, resumir a qualidade, remover primers quando necessário, inferir ASVs com DADA2, gerar a FeatureTable e as sequências representativas, atribuir taxonomia com classify-sklearn, construir uma árvore com align-to-tree-mafft-fasttree e então calcular diversidade com core-metrics-phylogenetic. OTU clustering continua disponível via q2-vsearch, mas o fluxo padrão atual do QIIME 2 é centrado em ASVs.`,
    ],
  },
  {
    id: "alphafold",
    name: "AlphaFold",
    category: "Predição estrutural",
    summary: "Ferramenta de predição de estrutura proteica por IA, amplamente usada para modelagem de monômeros, multímeros e avaliação de confiança estrutural.",
    applications: [
      "Predição de estrutura de proteínas",
      "Modelagem de complexos proteicos",
      "Avaliação de confiança com pLDDT, pTM e PAE",
      "Geração de modelos para docking, dinâmica molecular e análise funcional",
    ],
    tutorial: [
      `Tutorial 1 — Preparar sequência, bancos de dados e diretórios

A documentação oficial recomenda Linux, Docker e GPU NVIDIA. Para a instalação completa, o projeto informa que os bancos podem exigir até ~3 TB de disco, com centenas de gigabytes de download e mais de 2 TB descompactados; por isso, no uso prático, faz sentido separar uma opção com reduced_dbs para testes ou monômeros mais rápidos. O diretório de bancos não deve ficar dentro do diretório do repositório AlphaFold, senão o build do Docker fica mais lento.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do AlphaFold
cd ~/alphafold

# 3) Testar acesso à GPU via Docker
docker run --rm --gpus all nvidia/cuda:11.0-base nvidia-smi

# 4) Organizar diretórios de trabalho
mkdir -p $PWD/input $PWD/output
mkdir -p /data/alphafold_db

# 5) Criar FASTA de exemplo
cat > $PWD/input/target.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

# Baixar bancos de dados
# Opção completa
scripts/download_all_data.sh /data/alphafold_db

# Opção reduzida
scripts/download_all_data.sh /data/alphafold_db reduced_dbs`,
      `Tutorial 2 — Executar a predição estrutural

O fluxo oficial mais simples usa python3 docker/run_docker.py. Para monômeros, os presets principais são monomer, monomer_casp14 e monomer_ptm; este último adiciona medidas de confiança estrutural pareada, como pTM e PAE. Para complexos, usa-se --model_preset=multimer, com FASTA contendo múltiplas sequências.

Monômero com pTM/PAE
python3 docker/run_docker.py \
  --fasta_paths=$PWD/input/target.fasta \
  --max_template_date=2026-03-20 \
  --model_preset=monomer_ptm \
  --db_preset=reduced_dbs \
  --data_dir=/data/alphafold_db \
  --output_dir=$PWD/output \
  --models_to_relax=best \
  --enable_gpu_relax=true \
  --gpu_devices=0

Monômero padrão
python3 docker/run_docker.py \
  --fasta_paths=$PWD/input/target.fasta \
  --max_template_date=2026-03-20 \
  --model_preset=monomer \
  --db_preset=reduced_dbs \
  --data_dir=/data/alphafold_db \
  --output_dir=$PWD/output \
  --models_to_relax=best \
  --gpu_devices=0

Multímero / complexo proteico
cat > $PWD/input/complexo.fasta << 'EOF'
>chainA
SEQUENCIA_A
>chainB
SEQUENCIA_B
EOF

python3 docker/run_docker.py \
  --fasta_paths=$PWD/input/complexo.fasta \
  --max_template_date=2026-03-20 \
  --model_preset=multimer \
  --db_preset=full_dbs \
  --data_dir=/data/alphafold_db \
  --output_dir=$PWD/output \
  --models_to_relax=best \
  --gpu_devices=0`,
      `Tutorial 3 — Inspecionar saídas e métricas de confiança

O AlphaFold salva os resultados em uma subpasta do output_dir, incluindo ranked_0.pdb até ranked_4.pdb, ranking_debug.json, timings.json, features.pkl, arquivos unrelaxed_model_*, relaxed_model_* e result_model_*.pkl. O ranked_0.pdb é o modelo com maior confiança, e o ranqueamento usa pLDDT. O pLDDT também fica armazenado no campo B-factor do PDB, enquanto os arquivos result_model_*.pkl podem conter plddt, ptm e predicted_aligned_error quando você usa modelos com pTM.

# Ver estrutura de saída
ls -lh $PWD/output/target

# Ver ranking e tempos
cat $PWD/output/target/ranking_debug.json
cat $PWD/output/target/timings.json

# Ler rapidamente pLDDT médio e pTM
python3 - << 'PY'
import pickle, numpy as np
from pathlib import Path

target_dir = Path("output/target")
pkls = sorted(target_dir.glob("result_model_*.pkl"))

for p in pkls:
    with open(p, "rb") as fh:
        d = pickle.load(fh)
    mean_plddt = float(np.mean(d["plddt"])) if "plddt" in d else None
    ptm = d.get("ptm", None)
    pae = "predicted_aligned_error" in d
    print(f"{p.name}	mean_pLDDT={mean_plddt:.2f}" if mean_plddt is not None else p.name, end="")
    if ptm is not None:
        print(f"	pTM={ptm:.4f}", end="")
    print(f"	PAE={'yes' if pae else 'no'}")
PY`,
      `Tutorial 4 — Priorizar o melhor modelo e reutilizar MSAs

Depois da primeira execução, você pode reutilizar os MSAs com --use_precomputed_msas=true, o que é útil para testar outro preset, alterar relaxação ou comparar execuções sem refazer toda a etapa de busca evolutiva. A relaxação pode ser controlada com --models_to_relax=best, all ou none.

# Rerun reutilizando MSAs já calculados
python3 docker/run_docker.py \
  --fasta_paths=$PWD/input/target.fasta \
  --max_template_date=2026-03-20 \
  --model_preset=monomer_ptm \
  --db_preset=reduced_dbs \
  --data_dir=/data/alphafold_db \
  --output_dir=$PWD/output \
  --use_precomputed_msas=true \
  --models_to_relax=none \
  --gpu_devices=0

# Copiar o melhor modelo para downstream
mkdir -p downstream
cp $PWD/output/target/ranked_0.pdb downstream/target_ranked0.pdb

Na prática, o modelo que costuma seguir para docking, inspeção estrutural ou MD inicial é o ranked_0.pdb, complementado pela leitura de pLDDT, pTM e PAE para avaliar se a confiança é uniforme ou se há domínios ou loops mais incertos.

Bloco curto para o site

AlphaFold — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/alphafold

docker run --rm --gpus all nvidia/cuda:11.0-base nvidia-smi

mkdir -p $PWD/input $PWD/output
mkdir -p /data/alphafold_db

cat > $PWD/input/target.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

scripts/download_all_data.sh /data/alphafold_db reduced_dbs

python3 docker/run_docker.py \
  --fasta_paths=$PWD/input/target.fasta \
  --max_template_date=2026-03-20 \
  --model_preset=monomer_ptm \
  --db_preset=reduced_dbs \
  --data_dir=/data/alphafold_db \
  --output_dir=$PWD/output \
  --models_to_relax=best \
  --enable_gpu_relax=true \
  --gpu_devices=0

ls -lh $PWD/output/target
cat $PWD/output/target/ranking_debug.json
cat $PWD/output/target/timings.json
cp $PWD/output/target/ranked_0.pdb downstream/target_ranked0.pdb

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com AlphaFold local envolve preparar o FASTA, garantir GPU e Docker funcionais, baixar os bancos de dados e parâmetros do modelo, rodar a predição com docker/run_docker.py, inspecionar os arquivos ranked_*.pdb e ranking_debug.json, e então priorizar o ranked_0.pdb junto com métricas de confiança como pLDDT, pTM e PAE. Para monômeros rápidos, reduced_dbs é uma opção prática; para multímeros, o preset correto é multimer e a instalação precisa incluir também a base UniProt.`,
    ],
  },
  {
    id: "colabfold",
    name: "ColabFold",
    category: "Predição estrutural acelerada",
    summary: "Ferramenta de predição estrutural baseada em AlphaFold, otimizada para uso mais rápido e acessível, especialmente em servidores com GPU.",
    applications: [
      "Predição rápida de estruturas proteicas",
      "Modelagem de monômeros e complexos",
      "Geração local de MSA para lotes grandes",
      "Priorização de modelos por confiança estrutural",
      "Preparação de estruturas para docking, análise ou dinâmica molecular",
    ],
    tutorial: [
      `Tutorial 1 — Preparar sequência e ambiente de execução

O ColabFold aceita como entrada diretório com FASTA/A3M, arquivo FASTA, CSV/TSV ou A3M. Para predição de complexos, a própria documentação do LocalColabFold orienta separar as cadeias com : no FASTA. O projeto oficial também mostra instalação local via conda + pip, além de imagem Docker oficial.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do projeto
cd ~/colabfold_runs

# 3) Ativar ambiente
conda activate colabfold

# Se você estiver usando LocalColabFold instalado com pixi:
# export PATH="/caminho/para/localcolabfold/.pixi/envs/default/bin:$PATH"

# 4) Conferir instalação
colabfold_batch --help | head

# 5) Organizar diretórios
mkdir -p input output msas predictions

# Exemplo de FASTA para monômero
cat > input/target.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

# Exemplo de FASTA para complexo
cat > input/complexo.fasta << 'EOF'
>complexo_ab
SEQUENCIA_CADEIA_A:SEQUENCIA_CADEIA_B
EOF`,
      `Tutorial 2 — Gerar MSA: modo rápido com servidor público ou modo local para lotes grandes

Quando você passa um FASTA ou CSV ao colabfold_batch, o programa pode consultar automaticamente o servidor público de MSA. O próprio README recomenda esse caminho para small scale local structure/complex predictions. Para melhor uso de GPU, também é possível separar em dois passos com --msa-only.

Opção A — poucos alvos, usando o servidor público
# Tudo em uma etapa
colabfold_batch input/target.fasta output/target_run

# Separando MSA e predição
colabfold_batch input/target.fasta output/target_run --msa-only
colabfold_batch input/target.fasta output/target_run

O wiki oficial alerta que o servidor público de MSA tem rate limit, não deve ser usado em larga escala, e pode ser inadequado quando você não pode enviar as sequências para um serviço de terceiros.

Opção B — lotes grandes ou sequências sensíveis, usando busca local

Para geração local de MSA, o projeto recomenda preparar os bancos com setup_databases.sh e depois usar colabfold_search. A documentação oficial informa grande exigência de armazenamento para os bancos do ColabFold nesse fluxo local e descreve que buscas em lote exigem muita RAM.

# Preparar bancos sem pré-índice gigante
MMSEQS_NO_INDEX=1 ./setup_databases.sh /data/colabfold_db

# Gerar MSAs localmente
MMSEQS_IGNORE_INDEX=1 colabfold_search input/target.fasta /data/colabfold_db msas

Depois disso, a predição estrutural roda diretamente a partir da pasta de MSAs:

colabfold_batch msas predictions`,
      `Tutorial 3 — Executar a predição estrutural com opções de refinamento

O exemplo oficial do LocalColabFold usa colabfold_batch com parâmetros como --num-recycle, --amber, --templates, --use-gpu-relax, --num-models, --model-order e --random-seed. Esse é um bom padrão para execução local em servidor após o SSH.

Execução padrão para monômero
colabfold_batch \
  --num-recycle 3 \
  --num-models 5 \
  --random-seed 0 \
  input/target.fasta \
  output/target_run

Execução refinada com templates e relaxação
colabfold_batch \
  --num-recycle 3 \
  --amber \
  --templates \
  --use-gpu-relax \
  --num-models 5 \
  --model-order 1,2,3,4,5 \
  --random-seed 0 \
  input/target.fasta \
  output/target_refined

Execução para complexo
colabfold_batch \
  --num-recycle 3 \
  --amber \
  --templates \
  --use-gpu-relax \
  --num-models 5 \
  --random-seed 0 \
  input/complexo.fasta \
  output/complexo_run

A documentação do projeto também mantém uma imagem Docker oficial para ambientes onde você prefira rodar o pipeline containerizado.`,
      `Tutorial 4 — Inspecionar saídas e priorizar os melhores modelos

No fluxo de lote, o projeto informa que a pasta de saída contém os modelos previstos e arquivos auxiliares, incluindo PDB, JSON e PNG. O material oficial também diz que, nos notebooks AlphaFold2 do ColabFold, as estruturas são ordenadas por pLDDT médio para monômeros e por pTMscore para complexos, e que o campo B-factor do PDB é preenchido com pLDDT.

# Ver o conteúdo da saída
ls -lh output/target_refined

# Ver rapidamente os modelos produzidos
find output/target_refined -maxdepth 1 -type f | sort

Como regra prática, o melhor modelo para downstream costuma ser o primeiro ranqueado do conjunto final, junto da leitura de pLDDT e dos arquivos JSON/PNG associados para inspeção de confiança. Isso segue o modo como o ColabFold organiza e entrega as saídas.

Bloco curto para o site

ColabFold — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/colabfold_runs
conda activate colabfold

mkdir -p input output msas predictions

cat > input/target.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

# Poucos alvos: servidor público de MSA
colabfold_batch input/target.fasta output/target_run

# Ou separar MSA e predição
colabfold_batch input/target.fasta output/target_run --msa-only
colabfold_batch input/target.fasta output/target_run

# Lotes grandes: MSA local
MMSEQS_NO_INDEX=1 ./setup_databases.sh /data/colabfold_db
MMSEQS_IGNORE_INDEX=1 colabfold_search input/target.fasta /data/colabfold_db msas
colabfold_batch msas predictions

# Execução refinada
colabfold_batch \
  --num-recycle 3 \
  --amber \
  --templates \
  --use-gpu-relax \
  --num-models 5 \
  --model-order 1,2,3,4,5 \
  --random-seed 0 \
  input/target.fasta \
  output/target_refined

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com ColabFold envolve preparar o FASTA, ativar o ambiente local, decidir entre uso do servidor público de MSA para poucos alvos ou colabfold_search local para lotes grandes, executar a predição com colabfold_batch e então inspecionar os arquivos finais de estrutura e confiança. Para complexos, as cadeias podem ser fornecidas no mesmo FASTA separadas por :, e a execução refinada pode incluir --amber, --templates e --use-gpu-relax.

No ColabFold, o caminho rápido é ótimo para poucos jobs, mas para execução em escala ou dados sensíveis vale muito mais padronizar o pipeline com setup_databases.sh + colabfold_search + colabfold_batch.`,
    ],
  },
  {
    id: "itasser",
    name: "I-TASSER",
    category: "Modelagem estrutural",
    summary: "Ferramenta clássica de modelagem por threading, montagem estrutural iterativa e anotação funcional, útil para inferência estrutural e funcional de proteínas.",
    applications: [
      "Modelagem estrutural por threading",
      "Refinamento e montagem de modelos proteicos",
      "Predição funcional baseada em estrutura",
      "Priorização de modelos por C-score",
      "Geração de estruturas para análises downstream",
    ],
    tutorial: [
      `Tutorial 1 — Preparar sequência, pacote e diretórios

O I-TASSER Suite foi desenvolvido para Linux 64-bit. O download do standalone segue disponível no site do projeto, e o diretório principal contém o script central runI-TASSER.pl, além das bibliotecas e módulos auxiliares.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar no diretório do projeto
cd ~/itasser_runs

# 3) Ativar ambiente ou carregar dependências
conda activate itasser

# 4) Organizar diretórios
mkdir -p package lib input output

# 5) Exemplo de FASTA
cat > input/seq.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

A documentação histórica da suite descreve que o único arquivo obrigatório para começar é um seq.fasta dentro do diretório de dados da execução. O artigo também informa que bibliotecas e estruturas auxiliares podem ser atualizadas separadamente do pacote principal.`,
      `Tutorial 2 — Configurar bibliotecas e parâmetros de execução

No modo local, o fluxo descrito pelo próprio I-TASSER Suite usa o script runI-TASSER.pl, apontando para o diretório do pacote (-pkgdir), diretório das bibliotecas (-libdir), dados de entrada (-datadir), saída (-outdir) e Java (-java_home). O artigo também mostra opções como -runstyle serial ou -runstyle parallel, além de -LBS true, -EC true e -GO true para ativar anotações funcionais.

# Exemplo de variáveis
export PKGDIR=$HOME/itasser_runs/package
export LIBDIR=$HOME/itasser_runs/lib
export DATADIR=$HOME/itasser_runs/input
export OUTDIR=$HOME/itasser_runs/output
export JAVA_HOME=/usr/lib/jvm/java-11-openjdk-amd64

# Ajuda rápida do script principal
perl $PKGDIR/I-TASSERmod/runI-TASSER.pl

Se você quiser guiar a modelagem, o I-TASSER aceita restrições adicionais, templates definidos pelo usuário e exclusão de templates específicos. O artigo da suite também descreve arquivos opcionais de restrição passados por parâmetros adicionais ao script principal.`,
      `Tutorial 3 — Executar a modelagem estrutural

O exemplo oficial publicado para a suite usa runI-TASSER.pl em modo serial, com nome da sequência, ativação de predição funcional e controle de tempo via -light true e -hours. Esse continua sendo um bom padrão para um tutorial de uso geral em servidor Linux.

perl $PKGDIR/I-TASSERmod/runI-TASSER.pl \
  -pkgdir $PKGDIR \
  -libdir $LIBDIR \
  -runstyle serial \
  -LBS true \
  -EC true \
  -GO true \
  -seqname target \
  -datadir $DATADIR \
  -outdir $OUTDIR \
  -java_home $JAVA_HOME \
  -light true \
  -hours 6

Execução em modo paralelo

perl $PKGDIR/I-TASSERmod/runI-TASSER.pl \
  -pkgdir $PKGDIR \
  -libdir $LIBDIR \
  -runstyle parallel \
  -LBS true \
  -EC true \
  -GO true \
  -seqname target \
  -datadir $DATADIR \
  -outdir $OUTDIR \
  -java_home $JAVA_HOME \
  -light true \
  -hours 6

No servidor online, o projeto também deixa claro que a modelagem pode ser guiada por contact/distance restraints, templates definidos pelo usuário e exclusão de homólogos/template IDs específicos. Isso é útil para encaixar o I-TASSER em pipelines mais dirigidos por conhecimento prévio.`,
      `Tutorial 4 — Inspecionar modelos, C-score e anotações funcionais

O I-TASSER normalmente reporta até cinco modelos finais, correspondentes aos maiores clusters estruturais gerados a partir das simulações. A confiança de cada modelo é medida pelo C-score, e embora o modelo 1 geralmente seja o melhor, às vezes modelos de rank mais baixo podem ter C-score maior ou qualidade melhor.

O artigo da suite descreve arquivos como model1-5.pdb, cscore, lscore.txt, além das saídas de função em subpastas relacionadas a COACH, COFACTOR, TM-SITE e S-SITE. A saída padrão fica no diretório definido por -outdir.

# Ver os arquivos principais
ls -lh $OUTDIR

# Ver modelos gerados
ls -lh $OUTDIR/model*.pdb

# Ver C-score global
cat $OUTDIR/cscore

# Ver qualidade local
cat $OUTDIR/lscore.txt

# Ver anotações funcionais, quando habilitadas
find $OUTDIR -maxdepth 3 | grep -Ei 'coach|cofactor|tmsite|ssite'

Na prática, para downstream, o fluxo mais comum é começar pelo model1.pdb, checar o C-score, depois inspecionar os demais modelos quando houver dúvida de convergência ou quando algum modelo inferior apresentar melhor plausibilidade biológica.

Bloco curto para o site

I-TASSER — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/itasser_runs
conda activate itasser

mkdir -p package lib input output

cat > input/seq.fasta << 'EOF'
>target
MSEQUENCEAQUI
EOF

export PKGDIR=$HOME/itasser_runs/package
export LIBDIR=$HOME/itasser_runs/lib
export DATADIR=$HOME/itasser_runs/input
export OUTDIR=$HOME/itasser_runs/output
export JAVA_HOME=/usr/lib/jvm/java-11-openjdk-amd64

perl $PKGDIR/I-TASSERmod/runI-TASSER.pl \
  -pkgdir $PKGDIR \
  -libdir $LIBDIR \
  -runstyle serial \
  -LBS true \
  -EC true \
  -GO true \
  -seqname target \
  -datadir $DATADIR \
  -outdir $OUTDIR \
  -java_home $JAVA_HOME \
  -light true \
  -hours 6

ls -lh $OUTDIR
ls -lh $OUTDIR/model*.pdb
cat $OUTDIR/cscore
cat $OUTDIR/lscore.txt

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com I-TASSER envolve organizar a sequência em seq.fasta, configurar o diretório do pacote, bibliotecas, Java e saída, executar o runI-TASSER.pl em modo serial ou paralelo, e depois interpretar os arquivos model1-5.pdb, cscore e lscore.txt. Quando ativadas, as anotações funcionais também são geradas por módulos como COACH, COFACTOR, TM-SITE e S-SITE. O pacote standalone segue disponível na versão 5.2, enquanto o servidor online continua aceitando submissões de proteínas entre 10 e 1500 resíduos.`,
    ],
  },
  {
    id: "amber",
    name: "AMBER",
    category: "Dinâmica molecular",
    summary: "Suite clássica de modelagem e dinâmica molecular muito usada para biomoléculas, com ferramentas de preparo, simulação e análise.",
    applications: [
      "Preparação de sistemas proteína–ligante",
      "Minimização, aquecimento, equilíbrio e produção",
      "Dinâmica molecular em CPU ou GPU",
      "Análise de RMSD, RMSF, H-bonds e estrutura média",
      "Base para MM/PBSA, MM/GBSA e estudos conformacionais",
    ],
    tutorial: [
      `Tutorial 1 — Preparar topologia, coordenadas e caixa de solvatação

No fluxo geral do AMBER, a preparação costuma passar por antechamber para ligantes orgânicos, tleap para montar o sistema e saveAmberParm para gerar os arquivos finais de topologia e coordenadas. A própria documentação/tutorial mostra que o tleap é a versão terminal do LEaP, que solvateBox e solvateOct criam a caixa de solvatação, que addions2 é usado para neutralização, e que o saveAmberParm é o passo que grava os arquivos .parm7 e .rst7.

# 1) Conectar ao servidor
ssh usuario.udesc@192.168.1.7

# 2) Entrar na pasta do projeto
cd ~/amber_md

# 3) Ativar ambiente
conda activate amber

# 4) Organizar diretórios
mkdir -p 01_input 02_params 03_build 04_min 05_heat 06_equil 07_prod 08_analysis

Parametrização do ligante

O AmberTools inclui o antechamber para compostos orgânicos gerais, e o fluxo prático costuma combinar antechamber com parmchk2 antes do tleap. Isso encaixa bem com o papel do AmberTools como suíte de preparo e simulação completa.

# Exemplo: gerar mol2 com GAFF2 e depois frcmod
antechamber \
  -i 01_input/ligand.sdf -fi sdf \
  -o 02_params/ligand.mol2 -fo mol2 \
  -c bcc -s 2

parmchk2 \
  -i 02_params/ligand.mol2 -f mol2 \
  -o 02_params/ligand.frcmod

Montagem do sistema no tleap

O exemplo abaixo segue o padrão geral proteína + ligante + água TIP3P. No tutorial do BioExcel com AmberTools, o uso típico inclui source leaprc.protein.ff14SB, source leaprc.gaff2, source leaprc.water.tip3p, seguido de solvateBox, addions2 e saveAmberParm.

cat > 03_build/leap.in << 'EOF'
source leaprc.protein.ff14SB
source leaprc.gaff2
source leaprc.water.tip3p

loadamberparams ../02_params/ligand.frcmod
LIG = loadmol2 ../02_params/ligand.mol2
PROT = loadpdb ../01_input/protein.pdb

system = combine {PROT LIG}
check system
savepdb system system_dry.pdb

solvateBox system TIP3PBOX 10 iso
addions2 system Cl- 0
addions2 system Na+ 0

savepdb system system_solvated.pdb
saveAmberParm system system.parm7 system.rst7
quit
EOF

cd 03_build
tleap -f leap.in
cd ..`,
      `Tutorial 2 — Minimização, aquecimento e equilíbrio

Na prática, o pipeline clássico segue a ordem minimização → aquecimento NVT → equilíbrio NPT. O material didático baseado em AmberTools mostra exatamente essa lógica: primeiro aquecer em volume constante e depois equilibrar a densidade em pressão constante, mantendo a temperatura-alvo. O mesmo material também mostra um input típico de aquecimento com imin=0, nstlim, dt, ntb=1, ntp=0, ntt=3 e rampa de temperatura via nmropt=1; e um input de equilíbrio com irest=1, ntx=5, ntb=2 e ntp=1.

Minimização
cat > 04_min/min.in << 'EOF'
Minimization
&cntrl
  imin=1,
  maxcyc=10000,
  ncyc=5000,
  cut=8.0,
  ntb=1,
  ntpr=100
/
EOF

Aquecimento NVT
cat > 05_heat/heat.in << 'EOF'
Heating 0 -> 300 K
&cntrl
  imin=0,
  ntx=1,
  irest=0,
  nstlim=15000,
  dt=0.002,
  ntf=2, ntc=2,
  tempi=0.0, temp0=300.0,
  ntpr=500, ntwx=500, ntwr=500,
  cut=8.0,
  ntb=1,
  ntp=0,
  ntt=3, gamma_ln=2.0,
  ig=-1,
  nmropt=1
/
&wt type='TEMP0', istep1=0, istep2=12000, value1=0.0, value2=300.0 /
&wt type='TEMP0', istep1=12001, istep2=15000, value1=300.0, value2=300.0 /
&wt type='END' /
EOF

Equilíbrio NPT
cat > 06_equil/equil.in << 'EOF'
Density equilibration
&cntrl
  imin=0,
  nstlim=50000,
  dt=0.002,
  irest=1,
  ntx=5,
  ntpr=500, ntwx=500, ntwr=500,
  cut=8.0,
  temp0=300.0,
  ntt=3, gamma_ln=3.0,
  ntb=2,
  ntc=2, ntf=2,
  ntp=1, taup=2.0,
  iwrap=1, ioutfm=1
/
EOF

Rodando em CPU com sander

O AmberTools descreve o sander como o workhorse das simulações de MD, então ele é a opção mais universal para um tutorial genérico.

# Minimização
sander -O \
  -i 04_min/min.in \
  -o 04_min/min.out \
  -p 03_build/system.parm7 \
  -c 03_build/system.rst7 \
  -r 04_min/min.rst7 \
  -ref 03_build/system.rst7

# Aquecimento
sander -O \
  -i 05_heat/heat.in \
  -o 05_heat/heat.out \
  -p 03_build/system.parm7 \
  -c 04_min/min.rst7 \
  -r 05_heat/heat.rst7 \
  -x 05_heat/heat.nc \
  -ref 04_min/min.rst7

# Equilíbrio
sander -O \
  -i 06_equil/equil.in \
  -o 06_equil/equil.out \
  -p 03_build/system.parm7 \
  -c 05_heat/heat.rst7 \
  -r 06_equil/equil.rst7 \
  -x 06_equil/equil.nc`,
      `Tutorial 3 — Produção em CPU ou GPU

Se o servidor tiver apenas AmberTools, o caminho natural continua sendo o sander. Se houver instalação completa do Amber24, o pmemd é a opção mais rápida, e a própria página oficial destaca que ele entrega desempenho muito melhor em múltiplas CPUs e grande aceleração em GPUs.

Input genérico de produção
cat > 07_prod/prod.in << 'EOF'
Production MD
&cntrl
  imin=0,
  irest=1,
  ntx=5,
  nstlim=2500000,
  dt=0.002,
  ntc=2, ntf=2,
  cut=8.0,
  ntb=2,
  ntp=1, taup=2.0,
  ntt=3, gamma_ln=2.0,
  temp0=300.0,
  ntpr=5000, ntwx=5000, ntwr=5000,
  iwrap=1, ioutfm=1
/
EOF

Produção em CPU
sander -O \
  -i 07_prod/prod.in \
  -o 07_prod/prod.out \
  -p 03_build/system.parm7 \
  -c 06_equil/equil.rst7 \
  -r 07_prod/prod.rst7 \
  -x 07_prod/prod.nc

Produção em GPU
pmemd.cuda -O \
  -i 07_prod/prod.in \
  -o 07_prod/prod.out \
  -p 03_build/system.parm7 \
  -c 06_equil/equil.rst7 \
  -r 07_prod/prod.rst7 \
  -x 07_prod/prod.nc

Produção em MPI
mpirun -np 16 pmemd.MPI -O \
  -i 07_prod/prod.in \
  -o 07_prod/prod.out \
  -p 03_build/system.parm7 \
  -c 06_equil/equil.rst7 \
  -r 07_prod/prod.rst7 \
  -x 07_prod/prod.nc`,
      `Tutorial 4 — Analisar trajetória com cpptraj

O cpptraj é a ferramenta central de análise de trajetórias no ecossistema AMBER. O AmberTools lista cpptraj e pytraj como módulos de análise, e o AMBER-hub documenta que o cpptraj trabalha sobre frames lidos com trajin, aplicando ações como rms, rmsf, hbond, autoimage, average e muitas outras.

Exemplo: RMSD, RMSF e estrutura média
cat > 08_analysis/cpptraj.in << 'EOF'
parm 03_build/system.parm7
trajin 07_prod/prod.nc

autoimage
rms first @CA out 08_analysis/rmsd_ca.dat
atomicfluct out 08_analysis/rmsf_ca.dat @CA byres
average 08_analysis/avg.pdb pdb
run
EOF

cpptraj -i 08_analysis/cpptraj.in

Exemplo: ligações de hidrogênio
cat > 08_analysis/hbond.in << 'EOF'
parm 03_build/system.parm7
trajin 07_prod/prod.nc

autoimage
hbond HB out 08_analysis/hbond.dat avgout 08_analysis/hbond_avg.dat
run
EOF

cpptraj -i 08_analysis/hbond.in

Exemplo: resumo de temperatura, pressão e densidade

O tutorial BioExcel também destaca o uso de process_mdout.perl para resumir temperatura, pressão, energia, densidade e volume a partir dos arquivos .out.

$AMBERHOME/bin/process_mdout.perl \
  05_heat/heat.out \
  06_equil/equil.out \
  07_prod/prod.out

Bloco curto para o site

AMBER — comandos gerais após conectar ao servidor
ssh usuario.udesc@192.168.1.7
cd ~/amber_md
conda activate amber

mkdir -p 01_input 02_params 03_build 04_min 05_heat 06_equil 07_prod 08_analysis

antechamber -i 01_input/ligand.sdf -fi sdf -o 02_params/ligand.mol2 -fo mol2 -c bcc -s 2
parmchk2 -i 02_params/ligand.mol2 -f mol2 -o 02_params/ligand.frcmod

cat > 03_build/leap.in << 'EOF'
source leaprc.protein.ff14SB
source leaprc.gaff2
source leaprc.water.tip3p
loadamberparams ../02_params/ligand.frcmod
LIG = loadmol2 ../02_params/ligand.mol2
PROT = loadpdb ../01_input/protein.pdb
system = combine {PROT LIG}
solvateBox system TIP3PBOX 10 iso
addions2 system Cl- 0
addions2 system Na+ 0
saveAmberParm system system.parm7 system.rst7
quit
EOF

cd 03_build && tleap -f leap.in && cd ..

sander -O -i 04_min/min.in -o 04_min/min.out -p 03_build/system.parm7 -c 03_build/system.rst7 -r 04_min/min.rst7
sander -O -i 05_heat/heat.in -o 05_heat/heat.out -p 03_build/system.parm7 -c 04_min/min.rst7 -r 05_heat/heat.rst7 -x 05_heat/heat.nc
sander -O -i 06_equil/equil.in -o 06_equil/equil.out -p 03_build/system.parm7 -c 05_heat/heat.rst7 -r 06_equil/equil.rst7 -x 06_equil/equil.nc

pmemd.cuda -O \
  -i 07_prod/prod.in \
  -o 07_prod/prod.out \
  -p 03_build/system.parm7 \
  -c 06_equil/equil.rst7 \
  -r 07_prod/prod.rst7 \
  -x 07_prod/prod.nc

cat > 08_analysis/cpptraj.in << 'EOF'
parm 03_build/system.parm7
trajin 07_prod/prod.nc
autoimage
rms first @CA out 08_analysis/rmsd_ca.dat
atomicfluct out 08_analysis/rmsf_ca.dat @CA byres
average 08_analysis/avg.pdb pdb
run
EOF

cpptraj -i 08_analysis/cpptraj.in

Texto de apoio para a interface

Resumo técnico:
Após o login no servidor, o fluxo padrão com AMBER envolve parametrizar o ligante com antechamber e parmchk2, montar o sistema no tleap, salvar system.parm7 e system.rst7, fazer minimização, aquecimento NVT, equilíbrio NPT e então rodar a produção com sander ou pmemd.cuda. Para análise, o caminho mais comum é usar cpptraj para RMSD, RMSF, H-bonds, autoimage e estruturas médias. No estado atual da suíte, AmberTools25 fornece a maior parte das ferramentas de preparo e análise, enquanto o Amber24 adiciona o pmemd para melhor desempenho, especialmente em GPU.`,
    ],
  },
];

const infrastructureCatalog: InfrastructureItem[] = [
  {
    title: "Sequenciador MiSeq 100",
    type: "Sequenciamento",
    specs: [
      "1 sequenciador MiSeq 100 dedicado a dados NGS.",
      "Suporte a projetos de genômica, metagenômica e vigilância molecular.",
    ],
  },
  {
    title: "Servidor GPU para HPC e dinâmica molecular",
    type: "Servidor de alto desempenho",
    specs: [
      "44 núcleos Xeon 2694 e 88 threads.",
      "6 GPUs NVIDIA Tesla V100 de 16 GB cada.",
      "256 GB de RAM.",
      "24 TB de armazenamento.",
    ],
  },
  {
    title: "Servidor híbrido para bioinformática e modelagem",
    type: "Servidor institucional",
    specs: [
      "Dual Xeon 2696 (2 × 18 núcleos, 36 threads).",
      "472 GB de RAM.",
      "1 GPU AMD Radeon 7800 XT de 16 GB.",
      "1 dock NVMe de 4 TB.",
      "24 TB de HD + 10 TB de SSD.",
      "1 dock adicional com 24 TB de HD.",
    ],
  },
];

const MISEQ_IMAGE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAuAAAAHbCAYAAACKiy/6AAAEB2lUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4KPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDggNzkuMTY0MDUwLCAyMDE5LzEwLzAxLTE4OjAzOjE2ICAgICAgICAiPgogPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LmczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4KICA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIgogICAgeG1sbnM6ZGFtPSJodHRwOi8vd3d3LmRheS5jb20vZGFtLzEuMCIKICAgIHhtbG5zOnRpZmY9Imh0dHA6Ly9ucy5hZG9iZS5jb20vdGlmZi8xLjAvIgogICAgeG1sbnM6ZGM9Imh0dHA6Ly9wdXJsLm9yZy9kYy9lbGVtZW50cy8xLjEvIgogICBkYW06UGh5c2ljYWxoZWlnaHRpbmluY2hlcz0iNi41OTYzOTc4NzY3Mzk1MDIiCiAgIGRhbTpQaHlzaWNhbHdpZHRoaW5pbmNoZXM9IjEwLjIyMDk0NDQwNDYwMjA1IgogICBkYW06RmlsZWZvcm1hdD0iUE5HIgogICBkYW06UHJvZ3Jlc3NpdmU9Im5vIgogICBkYW06ZXh0cmFjdGVkPSIyMDI0LTEwLTA4VDIzOjM0OjUyLjU0OVoiCiAgIGRhbTpCaXRzcGVycGl4ZWw9IjMyIgogICBkYW06TUlNRXR5cGU9ImltYWdlL3BuZyIKICAgZGFtOlBoeXNpY2Fsd2lkdGhpbmRwaT0iNzIiCiAgIGRhbTpQaHlzaWNhbGhlaWdodGluZHBpPSI3MiIKICAgZGFtOk51bWJlcm9maW1hZ2VzPSIxIgogICBkYW06TnVtYmVyb2Z0ZXh0dWFsY29tbWVudHM9IjAiCiAgIGRhbTpzaGExPSJlZDA0YmMxMmY3YTdhODA1MDVlOGE5NDZiYmYwMjczMzllODljNTAwIgogICBkYW06c2l6ZT0iMTA5OTMxIgogICB0aWZmOkltYWdlTGVuZ3RoPSI0NzUiCiAgIHRpZmY6SW1hZ2VXaWR0aD0iNzM2IgogICBkYzpmb3JtYXQ9ImltYWdlL3BuZyIKICAgZGM6bW9kaWZpZWQ9IjIwMjQtMTAtMDhUMjM6MzU6MDUuNTQ5WiIvPgogPC9yZGY6UkRGPgo8L3g6eG1wbWV0YT4KPD94cGFja2V0IGVuZD0iciI/PhtTltAAAAAEZ0FNQQAAsY8L/GEFAAAKSWlDQ1BzUkdCIElFQzYxOTY2LTIuMQAASImdU3dYk/cWPt/3ZQ9WQtjwsZdsgQAiI6wIyBBZohCSAGGEEBJAxYWIClYUFRGcSFXEgtUKSJ2I4qAouGdBiohai1VcOO4f3Ke1fXrv7e371/u855zn/M55zw+AERImkeaiagA5UoU8Otgfj09IxMm9gAIVSOAEIBDmy8JnBcUAAPADeXh+dLA//AGvbwACAHDVLiQSx+H/g7pQJlcAIJEA4CIS5wsBkFIAyC5UyBQAyBgAsFOzZAoAlAAAbHl8QiIAqg0A7PRJPgUA2KmT3BcA2KIcqQgAjQEAmShHJAJAuwBgVYFSLALAwgCgrEAiLgTArgGAWbYyRwKAvQUAdo5YkA9AYACAmUIszAAgOAIAQx4TzQMgTAOgMNK/4KlfcIW4SAEAwMuVzZdL0jMUuJXQGnfy8ODiIeLCbLFCYRcpEGYJ5CKcl5sjE0jnA0zODAAAGvnRwf44P5Dn5uTh5mbnbO/0xaL+a/BvIj4h8d/+vIwCBAAQTs/v2l/l5dYDcMcBsHW/a6lbANpWAGjf+V0z2wmgWgrQevmLeTj8QB6eoVDIPB0cCgsL7SViob0w44s+/zPhb+CLfvb8QB7+23rwAHGaQJmtwKOD/XFhbnauUo7nywRCMW735yP+x4V//Y4p0eI0sVwsFYrxWIm4UCJNx3m5UpFEIcmV4hLpfzLxH5b9CZN3DQCshk/ATrYHtctswH7uAQKLDljSdgBAfvMtjBoLkQAQZzQyefcAAJO/+Y9AKwEAzZek4wAAvOgYXKiUF0zGCAAARKCBKrBBBwzBFKzADpzBHbzAFwJhBkRADCTAPBBCBuSAHAqhGJZBGVTAOtgEtbADGqARmuEQtMExOA3n4BJcgetwFwZgGJ7CGLyGCQRByAgTYSE6iBFijtgizggXmY4EImFINJKApCDpiBRRIsXIcqQCqUJqkV1II/ItchQ5jVxA+pDbyCAyivyKvEcxlIGyUQPUAnVAuagfGorGoHPRdDQPXYCWomvRGrQePYC2oqfRS+h1dAB9io5jgNExDmaM2WFcjIdFYIlYGibHFmPlWDVWjzVjHVg3dhUbwJ5h7wgkAouAE+wIXoQQwmyCkJBHWExYQ6gl7CO0EroIVwmDhDHCJyKTqE+0JXoS+cR4YjqxkFhGrCbuIR4hniVeJw4TX5NIJA7JkuROCiElkDJJC0lrSNtILaRTpD7SEGmcTCbrkG3J3uQIsoCsIJeRt5APkE+S+8nD5LcUOsWI4kwJoiRSpJQSSjVlP+UEpZ8yQpmgqlHNqZ7UCKqIOp9aSW2gdlAvU4epEzR1miXNmxZDy6Qto9XQmmlnafdoL+l0ugndgx5Fl9CX0mvoB+nn6YP0dwwNhg2Dx0hiKBlrGXsZpxi3GS+ZTKYF05eZyFQw1zIbmWeYD5hvVVgq9ip8FZHKEpU6lVaVfpXnqlRVc1U/1XmqC1SrVQ+rXlZ9pkZVs1DjqQnUFqvVqR1Vu6k2rs5Sd1KPUM9RX6O+X/2C+mMNsoaFRqCGSKNUY7fGGY0hFsYyZfFYQtZyVgPrLGuYTWJbsvnsTHYF+xt2L3tMU0NzqmasZpFmneZxzQEOxrHg8DnZnErOIc4NznstAy0/LbHWaq1mrX6tN9p62r7aYu1y7Rbt69rvdXCdQJ0snfU6bTr3dQm6NrpRuoW623XP6j7TY+t56Qn1yvUO6d3RR/Vt9KP1F+rv1u/RHzcwNAg2kBlsMThj8MyQY+hrmGm40fCE4agRy2i6kcRoo9FJoye4Ju6HZ+M1eBc+ZqxvHGKsNN5l3Gs8YWJpMtukxKTF5L4pzZRrmma60bTTdMzMyCzcrNisyeyOOdWca55hvtm82/yNhaVFnMVKizaLx5balnzLBZZNlvesmFY+VnlW9VbXrEnWXOss623WV2xQG1ebDJs6m8u2qK2brcR2m23fFOIUjynSKfVTbtox7PzsCuya7AbtOfZh9iX2bfbPHcwcEh3WO3Q7fHJ0dcx2bHC866ThNMOpxKnD6VdnG2ehc53zNRemS5DLEpd2lxdTbaeKp26fesuV5RruutK10/Wjm7ub3K3ZbdTdzD3Ffav7TS6bG8ldwz3vQfTw91jicczjnaebp8LzkOcvXnZeWV77vR5Ps5wmntYwbcjbxFvgvct7YDo+PWX6zukDPsY+Ap96n4e+pr4i3z2+I37Wfpl+B/ye+zv6y/2P+L/hefIW8U4FYAHBAeUBvYEagbMDawMfBJkEpQc1BY0FuwYvDD4VQgwJDVkfcpNvwBfyG/ljM9xnLJrRFcoInRVaG/owzCZMHtYRjobPCN8Qfm+m+UzpzLYIiOBHbIi4H2kZmRf5fRQpKjKqLupRtFN0cXT3LNas5Fn7Z72O8Y+pjLk722q2cnZnrGpsUmxj7Ju4gLiquIF4h/hF8ZcSdBMkCe2J5MTYxD2J43MC52yaM5zkmlSWdGOu5dyiuRfm6c7Lnnc8WTVZkHw4hZgSl7I/5YMgQlAvGE/lp25NHRPyhJuFT0W+oo2iUbG3uEo8kuadVpX2ON07fUP6aIZPRnXGMwlPUit5kRmSuSPzTVZE1t6sz9lx2S05lJyUnKNSDWmWtCvXMLcot09mKyuTDeR55m3KG5OHyvfkI/lz89sVbIVM0aO0Uq5QDhZML6greFsYW3i4SL1IWtQz32b+6vkjC4IWfL2QsFC4sLPYuHhZ8eAiv0W7FiOLUxd3LjFdUrpkeGnw0n3LaMuylv1Q4lhSVfJqedzyjlKD0qWlQyuCVzSVqZTJy26u9Fq5YxVhlWRV72qX1VtWfyoXlV+scKyorviwRrjm4ldOX9V89Xlt2treSrfK7etI66Trbqz3Wb+vSr1qQdXQhvANrRvxjeUbX21K3nShemr1js20zcrNAzVhNe1bzLas2/KhNqP2ep1/XctW/a2rt77ZtrWv913e/MOgx0VO97vlOy8tSt4V2u9RX31btLugt2PGmIbur/mft24R3dPxZ6Pe6V7B/ZF7+tqdG9s3K+/v7IJbVI2jR5IOnDlm4Bv2pvtmne1cFoqDsJB5cEn36Z8e+NQ6KHOw9zDzd+Zf7f1COtIeSvSOr91rC2jbaA9ob3v6IyjnR1eHUe+t/9+7zHjY3XHNY9XnqCdKD3x+eSCk+OnZKeenU4/PdSZ3Hn3TPyZa11RXb1nQ8+ePxd07ky3X/fJ897nj13wvHD0Ivdi2yW3S609rj1HfnD94UivW2/rZffL7Vc8rnT0Tes70e/Tf/pqwNVz1/jXLl2feb3vxuwbt24m3Ry4Jbr1+Hb27Rd3Cu5M3F16j3iv/L7a/eoH+g/qf7T+sWXAbeD4YMBgz8NZD+8OCYee/pT/04fh0kfMR9UjRiONj50fHxsNGr3yZM6T4aeypxPPyn5W/3nrc6vn3/3i+0vPWPzY8Av5i8+/rnmp83Lvq6mvOscjxx+8znk98ab8rc7bfe+477rfx70fmSj8QP5Q89H6Y8en0E/3Pud8/vwv94Tz+y1HOM8AAAAgY0hSTQAAeiYAAICEAAD6AAAAgOgAAHUwAADqYAAAOpgAABdwnLpRPAAAAAlwSFlzAAALEwAACxMBAJqcGAABooxJREFUeJzs/Xm8Zdd51wl/n7X23me6U81VUpVUmiXLjp3BduwMTuIpE2SA0B/oJpgwhABJ6PcDzdvQkA7dNKQbQhqafolJCAkhQBI3ECeBkISMNumEOI5t2ZZkzUOpSlV17607nXP2Xmu9f6w9nnPurZItl1Wl52tf3XP2sPbaw5V+69m/9TwSQkBRFEVRFEVRlOuD+Vx3QFEURVEURVFeTagAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOqABXFEVRFEVRlOuICnBFURRFURRFuY6oAFcURVEURVGU64gKcEVRFEVRFEW5jqgAVxRFURRFUZTriApwRVEURVEURbmOJJ/rDihKGxH5XHfhpuGee+7hW//4t9JbWuHEyZM89JGPsLy0xLve9U5eOPcc//5nfp63v/0r+bmf+2X+h//pr3H/PWf4c3/6z/DP//mPcOTIES5durRv23fdfTd33Xkn7373V3/ll33Zl/3Bzc0rDw6Hg7UsTXrTvEiMMRaCvXzpkimcE0CstZIkCcYYMdaKEaG64yIQEBERjKmegfgwVI+EIIiIVAtEEJEmhiCCQLVaCCGISH0EIJTr6/0JIbT2oXn4AoTm2LFpAqFsR7qb1o/tZDKhKIoFD7GIEGKbCMZYkCAhBATBJlYA4vfm1EPZeOwr9QmKCARfXQQpzy92urpYM0cvO1tvHtsLZf9b5xNC2X7VjmAEfAhNe3HP5rjVElhw7u272LRRHkcI9XVtmu9+J4S6M61TDc25ld9jc9XNa25QaLVVfQztjcqLG0KoPoJp1olIMMY6731urdlM4LFnL2/8zK/+6n/+hz/3vveNP/Hww4tPG7DWcuzYUf74H/8T/K2/9bd4+tnn+L/+r3/MO97xDn72P/w87/yKt/H5n/8G/uVP/Cv6vT4PPPg6Hn/sUxhx/PAP/zM+8pGP7Nu2cjCh9cwqyisNFeCKorxklkajwQ/8wP/5Y2ma/uFzL5zDB8ezzz3HZDLFGEPhHAIcOXKEtJdCAO8dk2mO9wHv3cL/OHYWSSMoKwEGoRFJLTUWgOofob1rW4SF0IjzluSTZtfyuFVHDh4MVho17iJ47+n1eqRpWrcTZWmnGxA8PvhyPBCVsHMORIiDkur84l7e+/pzLY6ra1INDVoXrnu88lulKuuVLeHZXMYO1bECYCphu3DbRi+3Zfb81Ws2qvo8O+BetN9Vl9U3onU3m/FW3ddywFX2t3Wz64epulbV9s2gSwgSQkiSJE16vWzQ7/dO3nPm1i/5sr/yV/78+MqV/+YTDz/8/86dbolzrnMPFUVRQAW4oihtSvHR6/U4dOjQnEieTCYcPnIk/eEf+uHf7fd7D/zGBz6IMZa018PahMEwaQSiCHvTacfnVkezjd1H3krUTSHqp/09ch01WbftiftUv+f3mTndBcfq7rtARpbHgf32AY9gqgjt7D/FYOkeM6lEe7mdJ2CormPsYy1uy/4uOrfq3C3x6lTHqDSmp3u+1XlI6zbPXsdqXdxnRjC3rl+FCeDLbdvnsY8q77a3QJRX37x0+9k+fvwsSAidZe2DtscN1duILp1hUmd5uwUfYGd3zEc//jAXL2/c/vf+3t/7raefeur+//gLv/DwYDDAe1/vaUy8w9baznJFURQV4IqiNJSKUERYWlqaEw3ee/737/u7P3r2jrMPvO/f/nvWVtdawjDUv6WKQBLwM6qrZadoVGV3i9pOcK2SRSjFolAf7+r7RmuHL6OnvtWX+X1lwacoCvfbZ/82QnPsA3rXrGtF0efHHQv2EVxrmaO55tXRCd1jtyVntZ2v11Wejyio22dSB4x9s9B32m/2qQ40F52nK46jJaV7terY9oJQeJj9XC9rtxo6y2YsL82JL7yubbFePVue4WjI+Rcv8uijj/E3v+dv/rvdvfEDeT4lSZr/rIoIaZry0Mc+xjSfLmpcUZRXKToJU1EUoPLSRqlxZXOTS5cusr6+Xv9cvnSJBx988IF3vP2df/TXf+MDLC8vU9urZ+l4OrpC5+q2zErIX3vffUsRfrq+z/13q8RaaPXu0zoClAOLyuXyUrpab7pAOy46ThvfWlUJ5JeFMPN5rt32wtBa0sjh6tbtF3+u5PLCldfUuba3aPZTi2tyiMTem/I56/V6PPrYY9xy6+n73/72r/za6XTKYDCof/r9Pv1+n6zXwzmnNhRFUWo0Aq4oCgAuz0mzjNvOnuXEqVO4PO+s35tM+NY/8Sf+1GQ6ZX1jneWl5dbarsip9PciwSHdfxxAaCzKVxEutQ2h9fvqWqdqP8rA/befVZlNRPrajjPfXGhdr5lJjwfvWh3vJR2ztIGUkeH2tbqm29ARstJZIu0v1YJ5vbuwjdl2Zk+/WSfdPWfbX3i8g85jsQHlwF32bT9gjGV9fYMv/MIv+taPfeyhnx+NRrX1BCBNU/b29hgOhuQzf1OKorx6UQGuKAoAO3t7rK2tce8993LvvfeSF41YCCFw5coWd99992tfOH8ea1v/6uj4IxqiLSRgAh2VWotAuQbF2Tr+/paVzpb1xMdrEbTtferjXMMxIq19WhMRDz6mLBSWBwv5xY1eu/iXcqBRDxtaZ9w6BFfr+1UPM9PBRe3Jws9h9ppeQ/MLQuWzLp99eAlh9K6LZWGbxhjW1zc4evTo2S/8oi/EGNN5hpIkZWl5iX5/wGQ8ufZjK4pyU6MCXFGUiHckScax4ycYjQ51BDghkCYj0jTrT6cTjDEzwcHFamc/jd1EM69NRXYn1l0daQunayBUfZnr4MLWm32q77M+ioOPRCXEq4mNTZaXNxkN3X1+M0QAAABJRU5ErkJggg==";

const publicResourcesCatalog: ResourceCategory[] = [
  {
    title: "NCBI e genômica",
    description: "Recursos centrais para sequências, genomas, literatura biomédica e anotações moleculares.",
    links: [
      { name: "NCBI", url: "https://www.ncbi.nlm.nih.gov", note: "Portal principal com genomas, proteínas, genes e literatura." },
      { name: "GenBank", url: "https://www.ncbi.nlm.nih.gov/genbank/", note: "Base pública de sequências nucleotídicas." },
      { name: "RefSeq", url: "https://www.ncbi.nlm.nih.gov/refseq/", note: "Conjuntos de referência para genes, RNAs e proteínas." },
      { name: "SRA", url: "https://www.ncbi.nlm.nih.gov/sra", note: "Repositório de dados brutos de sequenciamento." },
      { name: "GEO", url: "https://www.ncbi.nlm.nih.gov/geo/", note: "Expressão gênica, transcriptômica e epigenômica." },
      { name: "PubMed", url: "https://pubmed.ncbi.nlm.nih.gov/", note: "Literatura biomédica e ciências da vida." },
    ],
  },
  {
    title: "Ômicas e expressão gênica",
    description: "Plataformas para transcriptômica, proteômica, metabolômica e integração de dados multiômicos.",
    links: [
      { name: "EMBL-EBI", url: "https://www.ebi.ac.uk/", note: "Ecossistema amplo de recursos ômicos e moleculares." },
      { name: "ArrayExpress", url: "https://www.ebi.ac.uk/biostudies/arrayexpress", note: "Dados de expressão gênica e transcriptômica." },
      { name: "Expression Atlas", url: "https://www.ebi.ac.uk/gxa/home", note: "Atlas de expressão em tecidos, condições e organismos." },
      { name: "PRIDE", url: "https://www.ebi.ac.uk/pride/", note: "Repositório de proteômica por espectrometria de massas." },
      { name: "MetaboLights", url: "https://www.ebi.ac.uk/metabolights/", note: "Base pública para metabolômica." },
      { name: "BioStudies", url: "https://www.ebi.ac.uk/biostudies/", note: "Agrupa datasets multiômicos e metadados associados." },
    ],
  },
  {
    title: "Estrutura proteica e modelagem",
    description: "Bases e portais para estruturas experimentais, modelos preditos e classificação estrutural.",
    links: [
      { name: "RCSB PDB", url: "https://www.rcsb.org/", note: "Estruturas biomoleculares resolvidas experimentalmente." },
      { name: "AlphaFold Protein Structure Database", url: "https://alphafold.ebi.ac.uk/", note: "Modelos estruturais preditos por IA." },
      { name: "PDBe", url: "https://www.ebi.ac.uk/pdbe/", note: "Acesso europeu ao Protein Data Bank." },
      { name: "SCOP", url: "https://scop.mrc-lmb.cam.ac.uk/", note: "Classificação estrutural de proteínas." },
      { name: "CATH", url: "https://www.cathdb.info/", note: "Domínios estruturais e organização proteica." },
    ],
  },
  {
    title: "Química, compostos e farmacologia",
    description: "Recursos para moléculas pequenas, bioatividade, propriedades químicas e descoberta de fármacos.",
    links: [
      { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov/", note: "Compostos, bioensaios e propriedades químicas." },
      { name: "ChEMBL", url: "https://www.ebi.ac.uk/chembl/", note: "Bioatividade de compostos e alvos moleculares." },
      { name: "DrugBank", url: "https://go.drugbank.com/", note: "Fármacos, mecanismos de ação e alvos terapêuticos." },
      { name: "ZINC", url: "https://zinc.docking.org/", note: "Biblioteca de compostos para triagem virtual." },
      { name: "BindingDB", url: "https://www.bindingdb.org/", note: "Afinidades experimentais proteína-ligante." },
    ],
  },
  {
    title: "Vias, funções e anotações",
    description: "Bases para interpretação funcional, vias metabólicas, ontologias e famílias de proteínas.",
    links: [
      { name: "KEGG", url: "https://www.genome.jp/kegg/", note: "Vias metabólicas, genes, compostos e doenças." },
      { name: "Reactome", url: "https://reactome.org/", note: "Vias biológicas curadas e análise funcional." },
      { name: "Gene Ontology", url: "https://geneontology.org/", note: "Ontologia funcional para genes e proteínas." },
      { name: "UniProt", url: "https://www.uniprot.org/", note: "Proteínas, anotações funcionais e sequências." },
      { name: "InterPro", url: "https://www.ebi.ac.uk/interpro/", note: "Famílias proteicas, domínios e assinaturas." },
      { name: "Pfam", url: "https://pfam.xfam.org/", note: "Domínios proteicos e famílias evolutivas." },
    ],
  },
  {
    title: "Metagenômica, microbioma e taxonomia",
    description: "Portais para diversidade microbiana, taxonomia, microbiomas e metagenômica ambiental ou clínica.",
    links: [
      { name: "MGnify", url: "https://www.ebi.ac.uk/metagenomics/", note: "Análises e repositório de microbiomas e metagenômica." },
      { name: "SILVA", url: "https://www.arb-silva.de/", note: "Referência para rRNA e taxonomia microbiana." },
      { name: "Greengenes", url: "https://greengenes.secondgenome.com/", note: "Base clássica para taxonomia 16S." },
      { name: "GTDB", url: "https://gtdb.ecogenomic.org/", note: "Taxonomia genômica de bactérias e arqueias." },
      { name: "NCBI Taxonomy", url: "https://www.ncbi.nlm.nih.gov/taxonomy", note: "Nomenclatura e classificação taxonômica integradas ao NCBI." },
    ],
  },
];

const databasePortal = {
  title: "Base Genômica de Santa Catarina",
  description:
    "Ambiente dedicado para ampliar a base de dados moleculares de Santa Catarina com submissão de sequências de DNA, metadados e arquivos padronizados, além de acesso a conjuntos disponíveis para download.",
  depositTitle: "Depositar sequências de DNA",
  depositDescription:
    "Página dedicada para submissão de sequências, metadados e arquivos associados, fortalecendo a base de dados molecular de Santa Catarina.",
  depositLink: "#",
  depositLabel: "Abrir submissão",
  downloadTitle: "Baixar arquivos da base SC",
  downloadDescription:
    "Página dedicada ao acesso organizado de arquivos, datasets processados, planilhas, referências, relatórios e pacotes padronizados da base estadual de Santa Catarina.",
  downloadLink: "#",
  downloadLabel: "Abrir downloads",
};

const projects: ProjectItem[] = [
  {
    title: "Sequenciamento genético comparativo de isolados de Salmonella Minnesota de peru e frango de corte",
    status: "Em andamento",
    researcher: "Rafael Straus de Sá",
    affiliation: "Mestrando em Bioquímica e Biologia Molecular — PMBqBM / CAV / UDESC, Lages, SC",
    advisor: "Dra. Lenita de Cássia Moura Stefani",
    subprojects: [
      {
        title: "Vigilância e mapeamento genômico de Salmonella Minnesota e Salmonella Heidelberg isoladas da cadeia avícola através do sequenciamento genético completo",
        researcher: "Pedro Filipe de Souza Teles",
        affiliation: "Doutorando em Bioquímica e Biologia Molecular — PMBqBM / CAV / UDESC, Lages, SC",
      },
    ],
    groupSummary: `Estudo voltado à caracterização fenotípica e genômica de isolados de Salmonella Minnesota e Salmonella Heidelberg da cadeia avícola, com foco em resistência, virulência, biofilme e elementos genéticos móveis. O projeto fortalece a vigilância epidemiológica, a biosseguridade e a segurança alimentar na produção avícola.`,
  },
  {
    title: "Genômica da conservação de palmeiras do gênero Butia",
    status: "Em andamento",
    researcher: "Miklos Maximiliano Bajay (coordenador)",
    affiliation: "PMBqBM / UDESC",
    summary: "Genética da conservação e GBS aplicados ao gênero Butia.",
    groupSummary: `Projeto voltado ao estudo da diversidade e da estrutura genética de espécies do gênero Butia em diferentes formações vegetacionais, usando genotipagem por sequenciamento de nova geração (GBS). O objetivo é apoiar estratégias de manejo, conservação e educação ambiental a partir de dados genômicos aplicados à biodiversidade.`,
    subprojects: [
      {
        title: "Integrantes e parceria",
        researcher: "Layonel Alves de Sousa; Alessandra Santos da Silva; Saad Khan; Enéas Ricardo Konzen",
        affiliation: "Parceria: UFRGS Ceclimar",
      },
    ],
  },
  {
    title: "Uso de aditivos e suplementos na alimentação de vacas leiteiras como uma ferramenta de inovação tecnológica para melhorar a eficiência produtiva, a saúde animal e a qualidade do leite",
    status: "Em andamento",
    researcher: "Aleksandro Schafer da Silva (coordenador)",
    affiliation: "Período de execução: 01/02/2025 a 28/01/2028",
    summary: "Aditivos e suplementos para eficiência produtiva, saúde animal e qualidade do leite.",
    groupSummary: `Projeto estruturado em sete experimentos para avaliar diferentes aditivos e suplementos na alimentação de vacas leiteiras, com foco em produtividade, resposta imune, qualidade do leite, bem-estar animal e impacto ambiental. A proposta também inclui potencial de inovação tecnológica, geração de produto e formação de recursos humanos.`,
    subprojects: [
      {
        title: "Integrantes principais",
        researcher: "Miklos Maximiliano Bajay; Juan Philippe Teixeira; Priscila Dutra Ramos; Tainara de Cezaro Alberti; Fabio de Farias Neves",
        affiliation: "Pesquisa aplicada à produção leiteira, inovação e saúde animal",
      },
    ],
  },
  {
    title: "Genômica da Conservação de Eubalaena australis no Atlântico Sul",
    status: "Em andamento",
    researcher: "Miklos Maximiliano Bajay (coordenador)",
    affiliation: "UDESC em parceria com o Instituto Australis",
    summary: "Genômica da conservação aplicada à baleia-franca-austral no Atlântico Sul.",
    groupSummary: `Projeto dedicado à análise da diversidade, estrutura genética, conectividade populacional e tamanho efetivo populacional de Eubalaena australis no Atlântico Sul, com foco especial na costa brasileira. A proposta integra genotipagem em larga escala e genômica da conservação para subsidiar estratégias de manejo e políticas públicas.`,
    subprojects: [
      {
        title: "Integrantes e parceria",
        researcher: "Flayane Gonçalves de Oliveira; Karina Groch; Eduardo Renault",
        affiliation: "Parceria: Instituto Australis de Pesquisa e Monitoramento Ambiental",
      },
    ],
  },
];

const articleItems = [
  {
    title: "Integrative Proteome-Wide Structural Analysis and High-Throughput Docking Identify Broad-Spectrum Antiviral Scaffolds Against Zika, Yellow Fever, West Nile, Saint Louis Encephalitis, and Usutu Viruses",
    status: "Artigo original de pesquisa",
    authors: [
      "Anderson P. Soares",
      "Andre B. Penteado",
      "Juan P. Teixeira",
      "Rodrigo B. Kato",
      "Paolo M. de A. Zanotto",
      "Miklos M. Bajay",
      "Caio C. de M. Freire",
      "Daniel F. de Lima Neto",
    ],
    journal: "Frontiers in Cellular and Infection Microbiology",
    section: "Virus and Host",
    articleType: "Original Research article",
  },
  {
    title: "Estudo molecular de Fenebrutinib, Evobrutinib e PV-267 contra BTK e HLA-DR2 em esclerose múltipla",
    status: "Em desenvolvimento",
    authors: [
      "Bruna Braga Esteves",
      "Matheus Silva Alves",
      "Juan Philippe Teixeira",
      "Miklos Maximiliano Bajay",
      "Daniel Ferreira de Lima Neto",
      "Isaias Glezer",
    ],
    summary: "Estudo in silico com docking, ADME e dinâmica molecular contra BTK e HLA-DR2. Os resultados destacam BTK como alvo mais promissor.",
  },
  {
    title: "Automated Pocket-Oriented Docking and ADME-Integrated Analysis for Multi-Target Flavivirus Screening",
    status: "Em desenvolvimento",
    authors: [
      "Juan Philippe Teixeira",
      "Miklos Maximiliano Bajay",
      "Marcos Hikari Toyama",
      "Caio César de Melo Freire",
      "Lorenzo Borelli Ferraz Bettin",
      "Anderson Pereira Soares",
      "Daniel Santos Mansur",
      "Daniel Ferreira de Lima Neto",
    ],
    summary: "Triagem virtual automatizada contra múltiplos flavivírus, integrando docking orientado por bolsões e avaliação ADME-Tox para priorização de candidatos antivirais.",
  },
  { title: "MPox Proteome-wide TCD4 and TCD8 epitope prediction for the Brazilian population’s most frequent alleles", status: "Em andamento" },
  { title: "Residual SASA Profiling Reveals Glycosylation-Modulated, State-Dependent Conformational Epitopes in SARS-CoV-2 Spike", status: "Fase final" },
];

const team: TeamMember[] = [
  {
    name: "Miklos Maximiliano Bajay",
    role: "Coordenador",
    bio: "Professor associado da UDESC/CERES, bolsista CNPq PQ-2, membro permanente do PMBqBM e colaborador do PPGZOO. Atua em NGS, metagenômica, genética de populações, bioinformática, melhoramento genético e marcadores moleculares.",
    lattes: "http://lattes.cnpq.br/1605331961852725",
    linkedin: "https://www.linkedin.com/in/miklos-bajay-9595302b",  },
  {
    name: "Daniel Ferreira de Lima Neto",
    role: "Pesquisador — Pós-doutorado",
    bio: "Biomédico pela UEL, mestre em Infectologia pela UNIFESP e pós-doutorando com atuação em virologia estrutural computacional, imunoinformática, bioinformática evolutiva e biofísica molecular. Tem experiência em genômica e metagenômica viral, docking molecular, dinâmica molecular, quimioinformática e desenvolvimento de abordagens computacionais aplicadas à identificação de alvos virais, antivirais e vacinas.",
    lattes: "https://lattes.cnpq.br/1728785912077604",
    linkedin: "https://www.linkedin.com/in/daniel-ferreira-de-lima-neto-2a834b",
  },
  {
    name: "Juan Philippe Teixeira",
    role: "Pesquisador — Mestrado",
    bio: "Bacharel em Ciências Biológicas pela FURB, especialista em Bioquímica e Biologia Molecular Aplicadas à Saúde pela UNIFESP e mestrando no PMBqBM/UDESC. Atua em dinâmica molecular, evolução viral, docking molecular, biofísica computacional, RNA-Seq, metagenômica 16S e shotgun, machine learning em bioinformática e gestão de bancos de dados biológicos.",
    lattes: "https://lattes.cnpq.br/0449760365742650",
    linkedin: "https://www.linkedin.com/in/juan-philippe-t-923a49104/",
  },
  {
    name: "Saad Khan",
    role: "Pesquisador — Doutorado",
    bio: "Doutorando em Bioquímica e Biologia Molecular pela UDESC (PMBqBM), com formação em Botânica e Genética. Atua em RNA-Seq, machine learning, bioinformática vegetal e análise de dados genômicos em larga escala, integrando abordagens computacionais para investigação de desenvolvimento, sinalização e padrões moleculares em sistemas biológicos.",
    lattes: "https://lattes.cnpq.br/3247778779726413",
    linkedin: "https://www.linkedin.com/in/saad-khan-bioinformatician-434586157",
  },
  {
    name: "Alessandra da Silva Santos",
    role: "Pesquisadora — Doutorado",
    bio: "Licenciada em Ciências Biológicas pelo IFRS, mestre em Bioquímica e Biologia Molecular pela UDESC e doutoranda no PMBqBM/UDESC. Atua em sequenciamento genômico, bioquímica e biologia molecular aplicadas, com experiência em modulação intestinal, estresse calórico, aves e análise integrada de dados biológicos em pesquisa experimental e translacional.",
    lattes: "https://lattes.cnpq.br/1556726514104942",
    linkedin: "https://www.linkedin.com/in/alessandra-santos-a23291193",
  },
  {
    name: "Layonel Alves de Sousa",
    role: "Pesquisador — Doutorado PMBqBM",
    bio: "Mestre em Bioquímica e Biologia Molecular pela UDESC/CAV, engenheiro químico pela Unifacvest e técnico em Análises Químicas pelo IFSC. Doutorando no PMBqBM/UDESC, atua em genômica, bioinformática e metagenômica, com experiência em nanotecnologia, corantes, análise de dados biológicos e estudos sobre modulação da microbiota intestinal em sistemas animais.",
    lattes: "https://lattes.cnpq.br/1395637925694261",
    linkedin: "https://www.linkedin.com/in/layonel-sousa-829390207",
  },
  { name: "Tainara de Cezaro Alberti", role: "Pesquisadora — Mestrado PPGZOO", bio: "Mestranda vinculada ao PPGZOO, com participação nas atividades científicas do grupo e integração às ações do LABIO em pesquisa, análise biológica e suporte acadêmico." },
  { name: "Flayane Gonçalves de Oliveira", role: "Pesquisadora — Mestrado PMBqBM", bio: "Mestranda no PMBqBM, integrando as atividades científicas do laboratório com atuação em pesquisa e suporte a análises em bioquímica, biologia molecular e bioinformática aplicada." },
  { name: "Glauce Bergmann Castro", role: "Pesquisadora — Mestrado PPGPLAN / UDESC FAED", bio: "Mestranda no PPGPLAN da UDESC/FAED, integrada à equipe do LABIO em ações interdisciplinares, pesquisa, planejamento e articulação acadêmica." },
  { name: "Tatiane Piedade de Souza", role: "Pesquisadora — Pós-doutorado PMBqBM", bio: "Pós-doutoranda vinculada ao PMBqBM, com participação nas atividades científicas do laboratório e contribuição para o desenvolvimento de projetos integrados em biociências e bioinformática." },
  {
    name: "Priscila Dutra Ramos",
    role: "Pesquisadora — Doutorado PPGZoo",
    bio: "Médica Veterinária, pós-graduada em clínica médica e cirúrgica de pequenos animais, mestre em Zootecnia e doutoranda em Zootecnia. Atua em pesquisa aplicada à saúde e produção animal, com integração às ações científicas do laboratório e interface com bioquímica, biologia molecular e análise de dados biológicos.",
    lattes: "https://lattes.cnpq.br/8546629173910782",
    linkedin: "https://www.linkedin.com/in/priscila-dutra-ramos-599684225",
  },
  {
    name: "Laine Bordin",
    role: "Graduação — Bolsista de Extensão",
    bio: "Formada em Design pela UFSC e graduanda em Ciências Biológicas com ênfase em Biologia Marinha pela UDESC. Atua em design gráfico, marketing, design editorial, produção audiovisual, direção de arte e ilustração, integrando comunicação visual, extensão universitária e apoio à divulgação científica do laboratório.",
    lattes: "https://lattes.cnpq.br/3041111137758097",
    linkedin: "https://www.linkedin.com/in/laine-bordin-1ab2aa194",
  },
  {
    name: "Mauren Eduarda Avila Martins",
    role: "Graduação — Bolsista de Extensão",
    bio: "Graduanda em Ciências Biológicas com ênfase em Biologia Marinha pela UDESC, com experiência na integração entre pesquisa, ensino e extensão. Atua em biodiversidade, análise biológica e sustentabilidade, com vivência em manejo de fauna, necropsias, armazenamento de amostras biológicas e suporte a ações científicas e extensionistas no Laboratório de Bioinformática da UDESC.",
    lattes: "https://lattes.cnpq.br/1799291875702753",
    linkedin: "https://www.linkedin.com/in/mauren-eduarda-%C3%A1vila-martins-5b9324198",
  },
];

const featuredTeamNames = [
  "Juan Philippe Teixeira",
  "Miklos Maximiliano Bajay",
  "Daniel Ferreira de Lima Neto",
];

const teamGroups = [
  { title: "Coordenação", matcher: (role: string) => role.includes("Coordenador") },
  { title: "Pós-doutorado", matcher: (role: string) => role.includes("Pós-doutorado") },
  { title: "Doutorado", matcher: (role: string) => role.includes("Doutorado") },
  { title: "Mestrado", matcher: (role: string) => role.includes("Mestrado") },
  { title: "Graduação e Extensão", matcher: (role: string) => role.includes("Graduação") || role.includes("Extensão") },
];

function normalizeLabel(value?: string | null) {
  return (value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function getMunicipalityName(feature?: GeoJsonFeature | null) {
  const props = feature?.properties ?? {};
  return props.nome || props.name || props.NM_MUN || props.municipio || props.NOME || "Município";
}

function DynamicLabioLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-col leading-none">
      <span
        className={`font-semibold tracking-tight ${
          compact ? "text-3xl md:text-4xl" : "text-5xl md:text-7xl"
        }`}
      >
        LABIO - UDESC
      </span>
      <span
        className={`mt-1 uppercase tracking-[0.18em] ${
          compact ? "text-[8px] md:text-[9px]" : "text-xs md:text-sm"
        } ${compact ? "text-cyan-200/80" : "text-cyan-300/80"}`}
      >
        UDESC - CERES - Laboratório de Bioinformática
      </span>
    </div>
  );
}

function TutorialStepCard({
  step,
  index,
  softwareId,
  darkMode,
  isOpen,
  isCopied,
  onToggle,
  onCopy,
}: {
  step: string;
  index: number;
  softwareId: string;
  darkMode: boolean;
  isOpen: boolean;
  isCopied: boolean;
  onToggle: () => void;
  onCopy: (content: string, key: string) => void;
}) {
  const NL = String.fromCharCode(10);
  const lines = step.split(NL);
  const title = lines[0] || `Passo ${index + 1}`;
  const content = lines.slice(1).join(NL).trim();
  const stepKey = `${softwareId}-${index}`;

  return (
    <div
      className={`group overflow-hidden rounded-[24px] border transition-all duration-300 ${
        darkMode
          ? "border-white/10 bg-white/[0.03] hover:bg-cyan-400/[0.05] hover:border-cyan-300/20"
          : "border-slate-200 bg-white hover:bg-cyan-50/80 hover:border-cyan-200"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
      >
        <div>
          <p className={`text-xs uppercase tracking-[0.22em] ${darkMode ? "text-cyan-200/70" : "text-cyan-700"}`}>
            Tutorial {index + 1}
          </p>
          <h4 className="mt-2 text-base font-semibold leading-7 md:text-lg">{title}</h4>
        </div>
        <div className="flex items-center gap-3">
          <div
            className={`rounded-full border p-2 transition ${
              darkMode
                ? "border-white/10 bg-white/5 text-white/70"
                : "border-slate-200 bg-white text-slate-600"
            } ${isOpen ? "rotate-180" : ""}`}
          >
            <ChevronDown className="h-4 w-4" />
          </div>
        </div>
      </button>

      {isOpen && (
        <div className="px-5 pb-5">
          <div
            className={`relative overflow-hidden rounded-[22px] border shadow-2xl ${
              darkMode
                ? "border-white/10 bg-[#0b1020]"
                : "border-slate-200 bg-[#f8fafc]"
            }`}
          >
            <div
              className={`flex items-center justify-between border-b px-4 py-3 ${
                darkMode
                  ? "border-white/10 bg-white/[0.03]"
                  : "border-slate-200 bg-slate-100/80"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400/90" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/90" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/90" />
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(step, stepKey);
                }}
                className={`opacity-100 transition md:opacity-0 md:group-hover:opacity-100 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  darkMode
                    ? "border-white/10 bg-white/5 text-white/80 hover:bg-white/10"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-2">
                  {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {isCopied ? "Copiado" : "Copiar"}
                </span>
              </button>
            </div>
            <pre
              className={`overflow-x-auto px-4 py-4 text-sm leading-7 whitespace-pre-wrap ${
                darkMode ? "text-slate-100" : "text-slate-800"
              }`}
            >
              <code>{content}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LabBioinformaticaUDESC() {
  const [darkMode, setDarkMode] = useState(true);
  const [selectedCampus, setSelectedCampus] = useState("cav");
  const [selectedMunicipality, setSelectedMunicipality] = useState("Lages");
  const [mapZoom, setMapZoom] = useState(1);
  const [scGeoJson, setScGeoJson] = useState<GeoJsonData | null>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "error">("loading");
  const [typedHeadline, setTypedHeadline] = useState("");
  const [selectedLayer, setSelectedLayer] = useState<"virus" | "bacterias" | "animal">("bacterias");
  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(false);
  const [selectedSurveillanceYear, setSelectedSurveillanceYear] = useState<"2024" | "2025" | "2026">("2026");
  const [selectedGeneId, setSelectedGeneId] = useState<string>("blaCTXM15");
  const [hoveredGenePointYear, setHoveredGenePointYear] = useState<string | null>(null);
  const [hoveredBarGeneId, setHoveredBarGeneId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<"home" | "team" | "monitoring" | "monitoringYearDetail" | "geneDetail" | "tools" | "projects" | "services" | "privatePartner" | "database" | "deposit" | "downloads" | "softwareHub" | "softwareDetail" | "infrastructure" | "resourceHub" | "dashboardHub" | "accessRequest">("home");
  const [expandedProject, setExpandedProject] = useState<string | null>(null);
  const [selectedSoftwareId, setSelectedSoftwareId] = useState<string>("vina");
  const [selectedMonitoringYearDetail, setSelectedMonitoringYearDetail] = useState<"2024" | "2025" | "2026">("2024");
  const [openTutorialKey, setOpenTutorialKey] = useState<string | null>(null);
  const [copiedTutorialKey, setCopiedTutorialKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMap() {
      setMapStatus("loading");
      for (const source of MUNICIPALITY_SOURCES) {
        try {
          const response = await fetch(source);
          if (!response.ok) continue;
          const data = await response.json();
          if (data?.features?.length) {
            if (active) {
              setScGeoJson(data);
              setMapStatus("ready");
            }
            return;
          }
        } catch {
          continue;
        }
      }
      if (active) setMapStatus("error");
    }
    loadMap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let current = 0;
    setTypedHeadline("");
    const interval = setInterval(() => {
      current += 1;
      setTypedHeadline(HERO_HEADLINE.slice(0, current));
      if (current >= HERO_HEADLINE.length) clearInterval(interval);
    }, 24);
    return () => clearInterval(interval);
  }, []);

  const theme = darkMode
    ? {
        page: "bg-black text-white",
        bg: "bg-[radial-gradient(circle_at_top,rgba(54,84,255,0.18),transparent_35%),radial-gradient(circle_at_80%_20%,rgba(0,255,200,0.14),transparent_25%),linear-gradient(to_bottom,#050505,#000000,#050505)]",
        header: "border-white/10 bg-black/70",
        muted: "text-white/45",
        soft: "text-white/70",
        nav: "text-white/70",
        primaryBtn: "bg-white text-black hover:-translate-y-0.5",
        secondaryBtn: "border-white/15 bg-white/5 text-white hover:bg-white/10",
        card: "border-white/10 bg-white/[0.04]",
        cardStrong: "border-white/10 bg-white/5",
        accentCard: "border-white/10 bg-gradient-to-br from-cyan-400/10 to-indigo-500/10",
        pill: "border-cyan-400/20 bg-cyan-400/10 text-cyan-200",
        tag: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100",
        footer: "border-white/10 bg-black/60 text-white/45",
        avatar: "from-cyan-400/30 to-indigo-500/30",
      }
    : {
        page: "bg-white text-slate-900",
        bg: "bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.12),transparent_35%),radial-gradient(circle_at_80%_20%,rgba(16,185,129,0.10),transparent_25%),linear-gradient(to_bottom,#f8fafc,#ffffff,#eef2ff)]",
        header: "border-slate-200/80 bg-white/80",
        muted: "text-slate-500",
        soft: "text-slate-600",
        nav: "text-slate-600",
        primaryBtn: "bg-slate-900 text-white hover:-translate-y-0.5",
        secondaryBtn: "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
        card: "border-slate-200 bg-white/80",
        cardStrong: "border-slate-200 bg-white",
        accentCard: "border-slate-200 bg-gradient-to-br from-cyan-50 to-indigo-50",
        pill: "border-cyan-200 bg-cyan-50 text-cyan-700",
        tag: "border-cyan-200 bg-cyan-50 text-cyan-700",
        footer: "border-slate-200 bg-white/80 text-slate-500",
        avatar: "from-cyan-200 to-indigo-200",
      };

  const activeCampus = campuses.find((campus) => campus.id === selectedCampus) || campuses[0];
  const activeLayer = molecularLayers[selectedLayer];
  const selectedGeneSeries = geneSurveillanceSeries.find((item) => item.id === selectedGeneId) || geneSurveillanceSeries[0];
  const selectedYearCases = fictionalSurveillanceCases.filter((item) => item.year === selectedSurveillanceYear);
  const selectedYearGeneBars = geneSurveillanceSeries.map((item) => ({
    ...item,
    value: item.values.find((entry) => entry.year === selectedSurveillanceYear)?.value ?? 0,
  }));
  const selectedGeneCases = fictionalSurveillanceCases.filter((item) => item.geneId === selectedGeneSeries.id);
  const domainAccent = {
    Humano: darkMode ? "text-cyan-200 border-cyan-300/20 bg-cyan-400/10" : "text-cyan-700 border-cyan-200 bg-cyan-50",
    Animal: darkMode ? "text-amber-200 border-amber-300/20 bg-amber-400/10" : "text-amber-700 border-amber-200 bg-amber-50",
    Ambiente: darkMode ? "text-emerald-200 border-emerald-300/20 bg-emerald-400/10" : "text-emerald-700 border-emerald-200 bg-emerald-50",
  } as const;
  const activeMonitoringYearSummary = monitoringYearSummaries.find((item) => item.year === selectedMonitoringYearDetail) || monitoringYearSummaries[0];
  const activeMonitoringYearCases = fictionalSurveillanceCases.filter((item) => item.year === selectedMonitoringYearDetail);
  const mapModel = useMemo(() => {
    if (!scGeoJson) return null;
    const projection = geoMercator().fitSize([MAP_WIDTH, MAP_HEIGHT], scGeoJson as any);
    const pathGenerator = geoPath(projection as any);
    return {
      projection,
      features: scGeoJson.features.map((feature) => ({
        feature,
        name: getMunicipalityName(feature),
        path: pathGenerator(feature as any) || "",
      })),
    };
  }, [scGeoJson]);

  const mapTransform = `translate(${(MAP_WIDTH / 2) * (1 - mapZoom)} ${(MAP_HEIGHT / 2) * (1 - mapZoom)}) scale(${mapZoom})`;
  const march2026MapPoints = useMemo(() => {
    if (!mapModel) return [] as Array<SurveillancePoint & { x: number; y: number }>;
    const centroidPath = geoPath(mapModel.projection as any);
    return march2026SurveillancePoints
      .map((item) => {
        const municipality = mapModel.features.find(({ name }) => normalizeLabel(name) === normalizeLabel(item.city));
        if (!municipality) return null;
        const centroid = centroidPath.centroid(municipality.feature as any);
        if (!centroid || Number.isNaN(centroid[0]) || Number.isNaN(centroid[1])) return null;
        return { ...item, x: centroid[0], y: centroid[1] };
      })
      .filter(Boolean) as Array<SurveillancePoint & { x: number; y: number }>;
  }, [mapModel]);
  const overlayPanelClass = darkMode ? "border-white/12 bg-white/[0.05] text-white" : "border-white/50 bg-white/45 text-slate-900";
  const softBlueHover = darkMode
    ? "hover:border-cyan-300/20 hover:bg-cyan-400/[0.05]"
    : "hover:border-cyan-200 hover:bg-cyan-50/80";
  const overlayButtonClass = darkMode ? "border-white/15 bg-black/45 text-white" : "border-white/60 bg-white/75 text-slate-900";
  const layerPanelName = isLayerMenuOpen ? "Fechar monitoramento" : "Abrir monitoramento";

  const goToHomeSection = (sectionId: string) => {
    setActivePage("home");
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };
  const goToTeamPage = () => {
    setActivePage("team");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToMonitoringPage = () => {
    setActivePage("monitoring");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToMonitoringYearDetailPage = (year: "2024" | "2025" | "2026") => {
    setSelectedMonitoringYearDetail(year);
    setActivePage("monitoringYearDetail");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToGeneDetailPage = (id: string) => {
    setSelectedGeneId(id);
    setActivePage("geneDetail");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToToolsPage = () => {
    setActivePage("tools");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToProjectsPage = () => {
    setActivePage("projects");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToServicesPage = () => {
    setActivePage("services");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToPrivatePartnerPage = () => {
    setActivePage("privatePartner");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToDatabasePage = () => {
    setActivePage("database");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToDepositPage = () => {
    setActivePage("deposit");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToDownloadsPage = () => {
    setActivePage("downloads");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToSoftwareHubPage = () => {
    setActivePage("softwareHub");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToSoftwareDetailPage = (id: string) => {
    setSelectedSoftwareId(id);
    setActivePage("softwareDetail");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToInfrastructurePage = () => {
    setActivePage("infrastructure");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToResourceHubPage = () => {
    setActivePage("resourceHub");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToDashboardHubPage = () => {
    setActivePage("dashboardHub");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const goToAccessRequestPage = () => {
    setActivePage("accessRequest");
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };

  function ProjectsPage() {
    return (
      <section id="projects-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Projetos</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">
                Projetos de pesquisa em andamento, concluídos e em desenvolvimento
              </h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Esta página reúne os projetos científicos do LABIO em diferentes estágios, conectando vigilância genômica,
                modelagem estrutural, bioinformática aplicada e pesquisa translacional.
              </p>
            </div>
            <button
              type="button"
              onClick={() => goToHomeSection("home")}
              className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}
            >
              Voltar para a página inicial
            </button>
          </div>
        </div>

        <div className="mt-10 space-y-5">
          {projects.map((project, index) => {
            const isExpanded = expandedProject === project.title;
            const hasDetails = Boolean(project.researcher || project.summary || project.groupSummary || project.subprojects?.length);

            return (
              <div key={`${project.title}-${index}`} className={`rounded-[26px] border p-6 backdrop-blur-xl md:p-7 ${theme.card} ${softBlueHover}`}>
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="max-w-4xl">
                    <h4 className="text-lg font-medium leading-8 md:text-xl">{project.title}</h4>
                    {project.summary && !isExpanded && (
                      <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>{project.summary}</p>
                    )}
                  </div>

                  <div className="flex flex-col items-start gap-3 md:items-end">
                    <span className={`w-fit rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>
                      {project.status}
                    </span>
                    {hasDetails && (
                      <button
                        type="button"
                        onClick={() => setExpandedProject(isExpanded ? null : project.title)}
                        className={`rounded-2xl border px-4 py-2 text-sm font-semibold transition ${theme.secondaryBtn}`}
                      >
                        {isExpanded ? "Ocultar resumo" : "Ver resumo"}
                      </button>
                    )}
                  </div>
                </div>

                {hasDetails && isExpanded && (
                  <div className={`mt-6 rounded-[22px] border p-5 ${theme.cardStrong}`}>
                    <div className="space-y-5">
                      <div>
                        <h5 className="text-base font-semibold leading-7">{project.title}</h5>
                        {project.advisor && (
                          <p className={`mt-3 leading-7 ${theme.soft}`}>
                            <span className="font-semibold text-current">Orientadora:</span> {project.advisor}
                          </p>
                        )}
                        <p className={`leading-7 ${theme.soft}`}>
                          <span className="font-semibold text-current">Pesquisador:</span> {project.researcher}
                        </p>
                        <p className={`leading-7 ${theme.soft}`}>
                          <span className="font-semibold text-current">Vínculo:</span> {project.affiliation}
                        </p>
                      </div>

                      {project.subprojects?.[0] && (
                        <div>
                          <h5 className="text-base font-semibold leading-7">{project.subprojects[0].title}</h5>
                          <p className={`mt-3 leading-7 ${theme.soft}`}>
                            <span className="font-semibold text-current">Pesquisador:</span> {project.subprojects[0].researcher}
                          </p>
                          <p className={`leading-7 ${theme.soft}`}>
                            <span className="font-semibold text-current">Vínculo:</span> {project.subprojects[0].affiliation}
                          </p>
                        </div>
                      )}

                      {project.groupSummary && (
                        <div>
                          <p className="font-semibold">Resumo geral:</p>
                          {project.groupSummary.split("\n\n").map((paragraph, idx) => (
                            <p key={idx} className={`mt-3 leading-7 ${theme.soft}`}>
                              {paragraph}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-14">
          <div className="mb-8 max-w-4xl">
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Artigos</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">
              Artigos em andamento, concluídos e em fase final
            </h3>
          </div>

          <div className="space-y-5">
            {articleItems.map((article, index) => (
            <div key={`${article.title}-${index}`} className={`rounded-[26px] border p-6 backdrop-blur-xl md:p-7 ${theme.card} ${softBlueHover}`}>
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="max-w-4xl">
                  <h4 className="text-lg font-medium leading-8 md:text-xl">{article.title}</h4>
                  {article.articleType && (
                    <p className={`mt-3 text-sm font-medium ${theme.soft}`}>{article.articleType}</p>
                  )}
                  {article.journal && (
                    <p className={`mt-1 text-sm ${theme.soft}`}>{article.journal}{article.section ? ` · Sec. ${article.section}` : ""}</p>
                  )}
                  {article.authors && (
                    <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>
                      <span className="font-semibold text-current">Autores:</span> {article.authors.join(", ")}
                    </p>
                  )}
                  {article.summary && (
                    <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>
                      <span className="font-semibold text-current">Resumo:</span> {article.summary}
                    </p>
                  )}
                </div>
                <span className={`w-fit rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>
                  {article.status}
                </span>
              </div>
            </div>
          ))}
          </div>
        </div>
      </section>
    );
  }

  function MonitoringPage() {
    const timelineDescriptions: Record<string, string> = {
      "2024": "Sinais iniciais distribuídos entre litoral, oeste e costa sul, conectando resistência bacteriana, arboviroses e zoonoses ambientais.",
      "2025": "Expansão territorial com interface entre produção animal, cidades costeiras e vigilância integrada de organismos prioritários.",
      "2026": "Consolidação do painel One Health com maior diversidade de organismos, marcadores e territórios monitorados.",
    };

    const chartWidth = 560;
    const chartHeight = 240;
    const chartPadX = 52;
    const chartPadTop = 22;
    const chartPadBottom = 38;
    const geneValues = selectedGeneSeries.values;
    const lineMax = Math.max(...geneValues.map((item) => item.value), 10);
    const geneChartPoints = geneValues.map((item, index) => {
      const x = chartPadX + (index * (chartWidth - chartPadX * 2)) / Math.max(geneValues.length - 1, 1);
      const y = chartPadTop + ((lineMax - item.value) / lineMax) * (chartHeight - chartPadTop - chartPadBottom);
      const previous = index > 0 ? geneValues[index - 1].value : null;
      return {
        ...item,
        x,
        y,
        delta: previous === null ? null : item.value - previous,
      };
    });
    const geneLinePath = geneChartPoints.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
    const geneAreaPath = `${geneLinePath} L ${geneChartPoints[geneChartPoints.length - 1].x} ${chartHeight - chartPadBottom} L ${geneChartPoints[0].x} ${chartHeight - chartPadBottom} Z`;
    const activeGenePoint = geneChartPoints.find((item) => item.year === hoveredGenePointYear) || geneChartPoints[geneChartPoints.length - 1];
    const selectedYearMax = Math.max(...selectedYearGeneBars.map((item) => item.value), 10);
    const activeBarGene = geneSurveillanceSeries.find((item) => item.id === hoveredBarGeneId) || selectedGeneSeries;
  const selectedYearGeneTotal = selectedYearGeneBars.reduce((acc, item) => acc + item.value, 0);
  const activeBarGeneValue = selectedYearGeneBars.find((item) => item.id === activeBarGene.id)?.value ?? 0;
  const activeBarGeneShare = selectedYearGeneTotal > 0 ? Math.round((activeBarGeneValue / selectedYearGeneTotal) * 100) : 0;
  const selectedGeneDelta = selectedGeneSeries.values[2].value - selectedGeneSeries.values[0].value;
  const donutRadius = 68;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutOffset = donutCircumference * (1 - activeBarGeneShare / 100);

    return (
      <section id="monitoring-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Monitoramento SC</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Epidemiologia Molecular de Santa Catarina</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>O monitoramento foi estruturado sob a abordagem One Health, integrando saúde humana, saúde animal, ambiente e bioinformática aplicada. A plataforma conecta os polos de atuação em Chapecó, Lages (CAV) e Laguna a uma base municipal real de Santa Catarina, permitindo visualizar epidemiologia molecular, circulação de vírus e bactérias, interface animal, resistência genética e inteligência analítica em um mesmo ecossistema de vigilância.</p>
            </div>
            <button type="button" onClick={() => goToHomeSection("home")} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Voltar para a página inicial</button>
          </div>
        </div>

        <div className={`relative mt-10 w-full overflow-visible rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="mb-6 text-center xl:text-left">
            <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Mapa dinâmico</p>
            <h4 className="mt-2 text-2xl font-semibold md:text-3xl">Santa Catarina — base municipal real · Epidemiologia Molecular das cidades</h4>
            <p className={`mt-3 max-w-3xl text-sm leading-7 ${theme.soft}`}>Visualização integrada do monitoramento estadual entre 2024 e 2026, conectando saúde humana, saúde animal, ambiente e bioinformática aplicada.</p>
          </div>

          <div id="map-layer-panel" className={`absolute top-44 z-20 w-[360px] max-w-[calc(100%-1rem)] rounded-[28px] border p-5 shadow-2xl backdrop-blur-xl transition-all duration-300 xl:-right-52 ${overlayPanelClass} ${isLayerMenuOpen ? "right-2 opacity-100" : "right-2 opacity-0 pointer-events-none"}`}>
            <p className={`text-xs uppercase tracking-[0.24em] ${darkMode ? "text-white/70" : "text-slate-600"}`}>{layerPanelName}</p>
            <h5 className="mt-2 text-xl font-semibold">{activeLayer.title}</h5>
            <p className={`mt-2 text-sm leading-6 ${darkMode ? "text-white/80" : "text-slate-700"}`}>{activeLayer.subtitle}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button onClick={() => setSelectedLayer("virus")} className={`rounded-2xl border px-3 py-2 text-sm font-semibold ${selectedLayer === "virus" ? "ring-2 ring-cyan-400/60" : ""}`}>Vírus</button>
              <button onClick={() => setSelectedLayer("bacterias")} className={`rounded-2xl border px-3 py-2 text-sm font-semibold ${selectedLayer === "bacterias" ? "ring-2 ring-cyan-400/60" : ""}`}>Patógenos</button>
              <button onClick={() => setSelectedLayer("animal")} className={`rounded-2xl border px-3 py-2 text-sm font-semibold ${selectedLayer === "animal" ? "ring-2 ring-cyan-400/60" : ""}`}>Animal</button>
            </div>
            <div className="mt-4 space-y-3">
              {activeLayer.items.map((item) => (
                <div key={item} className={`rounded-2xl border p-3 ${theme.card}`}>
                  <p className={`text-sm leading-6 ${theme.soft}`}>{item}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {monitoringYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => setSelectedSurveillanceYear(year)}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold shadow-xl backdrop-blur-xl transition ${selectedSurveillanceYear === year ? theme.primaryBtn : `${theme.secondaryBtn} ${darkMode ? "bg-black/45" : "bg-white/85"}`}`}
                >
                  {year}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 md:justify-end">
              <button
                type="button"
                onClick={() => setIsLayerMenuOpen((value) => !value)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] shadow-xl backdrop-blur-xl transition ${overlayButtonClass}`}
                aria-expanded={isLayerMenuOpen}
                aria-controls="map-layer-panel"
              >
                {layerPanelName}
                <ChevronDown className={`h-3.5 w-3.5 transition ${isLayerMenuOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
          </div>

          <div className={`relative overflow-hidden rounded-[30px] border ${darkMode ? "border-white/10 bg-transparent" : "border-slate-200 bg-transparent"}`}>
            <div className="absolute right-5 top-5 z-20 flex flex-col items-end gap-2">
              <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.24em] shadow-xl backdrop-blur-xl ${darkMode ? "border-white/12 bg-black/45 text-white/75" : "border-slate-200 bg-white/85 text-slate-700"}`}>
                <Search className="h-3.5 w-3.5" />
                Zoom
              </div>
              <div className={`overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-xl ${darkMode ? "border-white/12 bg-black/55" : "border-slate-200 bg-white/90"}`}>
                <button
                  type="button"
                  onClick={() => setMapZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className={`flex h-11 w-11 items-center justify-center transition ${darkMode ? "text-white hover:bg-white/10" : "text-slate-800 hover:bg-slate-100"}`}
                  aria-label="Aumentar zoom"
                >
                  <Plus className="h-4.5 w-4.5" />
                </button>
                <div className={darkMode ? "h-px bg-white/10" : "h-px bg-slate-200"} />
                <button
                  type="button"
                  onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                  className={`flex h-11 w-11 items-center justify-center transition ${darkMode ? "text-white hover:bg-white/10" : "text-slate-800 hover:bg-slate-100"}`}
                  aria-label="Diminuir zoom"
                >
                  <Minus className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>
            <div className="relative mx-auto h-[960px] w-full max-w-6xl pt-24 md:h-[1080px] md:pt-28">
              {mapModel ? (
                <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-full w-full">
                  <rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} fill="transparent" />
                  <g transform={mapTransform}>
                    {mapModel.features.map(({ name, path }) => {
                      const isSelected = name === selectedMunicipality;
                      return <path key={`${name}-${path.length}`} d={path} fill={isSelected ? (darkMode ? "rgba(34,211,238,0.55)" : "rgba(56,189,248,0.55)") : darkMode ? "rgba(99,102,241,0.20)" : "rgba(191,219,254,0.85)"} stroke={darkMode ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.20)"} strokeWidth={isSelected ? 1.5 : 0.7} onClick={() => setSelectedMunicipality(name)}><title>{name}</title></path>;
                    })}
                    {campuses.map((campus) => {
                      const point = mapModel.projection([campus.lng, campus.lat]);
                      if (!point) return null;
                      const [x, y] = point as [number, number];
                      const active = campus.id === selectedCampus;
                      const label = campus.mapLabel || campus.sigla;
                      const labelDx = campus.labelDx ?? 14;
                      const labelDy = campus.labelDy ?? -14;
                      const labelAnchor = campus.labelAnchor ?? "start";
                      const rawLabelX = x + labelDx;
                      const rawLabelY = y + labelDy;
                      const approxWidth = Math.max(132, label.length * 7.4);
                      const unclampedRectX = labelAnchor === "start" ? rawLabelX - 12 : labelAnchor === "middle" ? rawLabelX - approxWidth / 2 : rawLabelX - approxWidth + 12;
                      const rectX = Math.max(14, Math.min(MAP_WIDTH - approxWidth - 14, unclampedRectX));
                      const labelX = labelAnchor === "start" ? rectX + 12 : labelAnchor === "middle" ? rectX + approxWidth / 2 : rectX + approxWidth - 12;
                      const rectY = Math.max(12, rawLabelY - 18);
                      return (
                        <g key={campus.id} onClick={() => { setSelectedCampus(campus.id); setSelectedMunicipality(campus.city); }}>
                          <rect
                            x={x - (active ? 11 : 9)}
                            y={y - (active ? 11 : 9)}
                            width={active ? 22 : 18}
                            height={active ? 22 : 18}
                            rx="6"
                            ry="6"
                            fill={active ? "#22d3ee" : (darkMode ? "#a3e635" : "#16a34a")}
                            stroke={darkMode ? "white" : "#0f172a"}
                            strokeWidth="2"
                            transform={`rotate(45 ${x} ${y})`}
                          />
                          <circle cx={x} cy={y} r={active ? 3.5 : 3} fill={darkMode ? "#020617" : "white"} />
                          <rect
                            x={rectX}
                            y={rectY}
                            rx="12"
                            ry="12"
                            width={approxWidth}
                            height="26"
                            fill={darkMode ? "rgba(2,6,23,0.78)" : "rgba(255,255,255,0.92)"}
                            stroke={active ? (darkMode ? "rgba(34,211,238,0.42)" : "rgba(8,145,178,0.35)") : (darkMode ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.12)")}
                          />
                          <text
                            x={labelX}
                            y={rectY + 17}
                            textAnchor={labelAnchor}
                            fontSize="12.5"
                            fontWeight="700"
                            fill={darkMode ? "white" : "#0f172a"}
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}
                    {selectedLayer === "virus" && virusHotspots.map((spot) => {
                      const point = mapModel.projection([spot.lng, spot.lat]);
                      if (!point) return null;
                      const [x, y] = point as [number, number];
                      return (
                        <g key={spot.id}>
                          <circle cx={x} cy={y} r="16" fill="rgba(239,68,68,0.12)" className="virus-pulse" />
                          <circle cx={x} cy={y} r="7" fill="#ef4444" stroke={darkMode ? "white" : "#fff"} strokeWidth="2" />
                          <text x={x + 12} y={y + 22} fontSize="12" fontWeight="700" fill={darkMode ? "#fca5a5" : "#991b1b"}>{spot.label}</text>
                        </g>
                      );
                    })}
                    {selectedLayer === "bacterias" && selectedYearCases.map((item) => {
                      const point = mapModel.projection([item.lng, item.lat]);
                      if (!point) return null;
                      const [x, y] = point as [number, number];
                      const isSelectedGene = item.geneId === selectedGeneSeries.id;
                      return (
                        <g key={item.id} onClick={() => setSelectedMunicipality(item.city)}>
                          <circle cx={x} cy={y} r={isSelectedGene ? 18 : 14} fill={isSelectedGene ? "rgba(34,211,238,0.16)" : "rgba(245,158,11,0.14)"} className="virus-pulse" />
                          <circle cx={x} cy={y} r={isSelectedGene ? 8 : 6} fill={isSelectedGene ? "#22d3ee" : "#f59e0b"} stroke={darkMode ? "white" : "#fff"} strokeWidth="2" />
                          <text x={x + 12} y={y + 18} fontSize="12" fontWeight="700" fill={darkMode ? "#e2e8f0" : "#0f172a"}>{item.city}</text>
                          <title>{`${item.city} · ${item.label} · ${item.gene} · carga ${item.load}`}</title>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              ) : (
                <div className="flex h-full items-center justify-center px-6 text-center">
                  <p className={theme.soft}>{mapStatus === "loading" ? "Carregando a malha municipal real de Santa Catarina..." : "Não foi possível carregar o mapa agora."}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {monitoringYears.map((year) => {
            const cases = fictionalSurveillanceCases.filter((item) => item.year === year);
            return (
              <button
                key={year}
                type="button"
                onClick={() => goToMonitoringYearDetailPage(year)}
                className={`rounded-[30px] border p-7 backdrop-blur-xl text-left transition hover:-translate-y-1 ${theme.card} ${softBlueHover}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Linha temporal</p>
                  <span className={`rounded-full border px-3 py-1 text-xs ${theme.tag}`}>{cases.length} registro{cases.length > 1 ? "s" : ""}</span>
                </div>
                <h4 className="mt-4 text-2xl font-semibold">{year}</h4>
                <p className={`mt-3 leading-7 ${theme.soft}`}>{timelineDescriptions[year]}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {cases.map((item) => (
                    <span key={item.id} className={`rounded-full border px-3 py-2 text-xs ${theme.cardStrong}`}>
                      {item.city} · {item.gene}
                    </span>
                  ))}
                </div>
                <p className="mt-5 text-sm font-semibold underline underline-offset-4">Abrir página de {year}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-10 w-full">
          <div className={`rounded-[34px] border p-7 backdrop-blur-xl md:p-8 ${theme.card} ${softBlueHover}`}>
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Gráfico interativo</p>
                <h3 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">Evolução integrada de genes e marcadores prioritários</h3>
                <p className={`mt-3 max-w-3xl text-base leading-7 ${theme.soft}`}>Passe o cursor nos pontos para visualizar aumento ou redução anual. Os valores são demonstrativos e pensados para mostrar o comportamento esperado do dashboard.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {geneSurveillanceSeries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedGeneId(item.id);
                      setHoveredGenePointYear(null);
                      goToGeneDetailPage(item.id);
                    }}
                    className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${selectedGeneSeries.id === item.id ? theme.primaryBtn : theme.secondaryBtn}`}
                  >
                    {item.gene}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-7 grid gap-5 xl:grid-cols-[1.16fr_1.24fr]">
              <div className={`rounded-[28px] border p-6 md:p-7 ${theme.accentCard}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Marcador em destaque</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <h4 className="text-2xl font-semibold">{selectedGeneSeries.gene}</h4>
                  <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] ${domainAccent[selectedGeneSeries.domain]}`}>
                    {selectedGeneSeries.domain}
                  </span>
                </div>
                <p className={`mt-2 text-sm leading-6 ${theme.soft}`}>{selectedGeneSeries.markerType} · {selectedGeneSeries.classLabel}</p>
                <p className={`mt-4 leading-7 ${theme.soft}`}>{selectedGeneSeries.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedGeneSeries.pathogenExamples.map((item) => (
                    <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => goToGeneDetailPage(selectedGeneSeries.id)}
                  className={`mt-5 rounded-2xl px-5 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}
                >
                  Abrir página do marcador
                </button>
                <div className="mt-5 grid grid-cols-3 gap-3">
                  {selectedGeneSeries.values.map((item) => {
                    const previous = selectedGeneSeries.values.find((entry) => Number(entry.year) === Number(item.year) - 1)?.value ?? null;
                    const delta = previous === null ? null : item.value - previous;
                    return (
                      <div key={item.year} className={`rounded-[22px] border p-4 ${theme.card}`}>
                        <p className={`text-[10px] uppercase tracking-[0.2em] ${theme.muted}`}>{item.year}</p>
                        <p className="mt-2 text-2xl font-semibold">{item.value}</p>
                        <p className={`mt-1 text-xs ${delta === null ? theme.muted : delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {delta === null ? "base inicial" : `${delta >= 0 ? "+" : ""}${delta} vs. ano anterior`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={`rounded-[28px] border p-5 md:p-6 ${theme.cardStrong}`}>
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Tendência anual</p>
                    <h4 className="mt-2 text-xl font-semibold">{selectedGeneSeries.gene} — 2024 a 2026</h4>
                  </div>
                  <div className={`rounded-full border px-4 py-2 text-sm ${theme.card}`}>
                    {activeGenePoint.year} · {activeGenePoint.value} detecções fictícias
                  </div>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-[250px] w-full min-w-[520px]">
                    <defs>
                      <linearGradient id="gene-area-gradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={darkMode ? "rgba(34,211,238,0.42)" : "rgba(6,182,212,0.38)"} />
                        <stop offset="100%" stopColor="rgba(34,211,238,0.02)" />
                      </linearGradient>
                    </defs>
                    {[0, 1, 2, 3].map((line) => {
                      const y = chartPadTop + ((chartHeight - chartPadTop - chartPadBottom) / 3) * line;
                      return <line key={line} x1={chartPadX} y1={y} x2={chartWidth - chartPadX} y2={y} stroke={darkMode ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.10)"} strokeDasharray="4 6" />;
                    })}
                    <path d={geneAreaPath} fill="url(#gene-area-gradient)" />
                    <path d={geneLinePath} fill="none" stroke={darkMode ? "#22d3ee" : "#0891b2"} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                    {geneChartPoints.map((point) => (
                      <g key={point.year}>
                        <circle cx={point.x} cy={point.y} r="10" fill={darkMode ? "rgba(34,211,238,0.14)" : "rgba(14,165,233,0.16)"} />
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r="5"
                          fill={darkMode ? "#67e8f9" : "#0891b2"}
                          onMouseEnter={() => setHoveredGenePointYear(point.year)}
                          onMouseLeave={() => setHoveredGenePointYear(null)}
                        />
                        <text x={point.x} y={chartHeight - 12} textAnchor="middle" fontSize="12" fill={darkMode ? "rgba(255,255,255,0.65)" : "rgba(15,23,42,0.65)"}>{point.year}</text>
                        <text x={point.x} y={point.y - 16} textAnchor="middle" fontSize="12" fontWeight="700" fill={darkMode ? "#e2e8f0" : "#0f172a"}>{point.value}</text>
                      </g>
                    ))}
                  </svg>
                </div>
                <div className={`mt-4 rounded-[22px] border p-4 ${theme.card}`}>
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Hover / ponto ativo</p>
                  <p className="mt-2 text-lg font-semibold">{activeGenePoint.year}</p>
                  <p className={`mt-1 text-sm ${theme.soft}`}>Valor demonstrativo: {activeGenePoint.value}</p>
                  <p className={`mt-2 text-sm ${activeGenePoint.delta === null ? theme.muted : activeGenePoint.delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                    {activeGenePoint.delta === null ? "Ano base do recorte demonstrativo." : activeGenePoint.delta >= 0 ? `Aumento de ${activeGenePoint.delta} em relação ao ano anterior.` : `Redução de ${Math.abs(activeGenePoint.delta)} em relação ao ano anterior.`}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className={`mt-6 rounded-[34px] border p-7 backdrop-blur-xl md:p-8 ${theme.card} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Painel anual</p>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">Distribuição por genes e marcadores em {selectedSurveillanceYear}</h3>
            <p className={`mt-3 text-base leading-7 ${theme.soft}`}>Substituímos o painel estreito por uma composição mais visual, com participação relativa, comparação anual e leitura estratégica do gene selecionado.</p>

            <div className="mt-6 grid gap-4 lg:grid-cols-[0.96fr_1.04fr]">
              <div className={`rounded-[26px] border p-6 ${theme.accentCard}`}>
                <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Participação relativa</p>
                  <div className="relative mt-6 flex h-80 w-80 items-center justify-center">
                    <div className={`absolute inset-[21%] rounded-full border backdrop-blur-md shadow-2xl ${darkMode ? "border-white/12 bg-white/[0.04]" : "border-white/80 bg-white/88"}`} />
                    <svg viewBox="0 0 180 180" className="h-[19rem] w-[19rem] -rotate-90 drop-shadow-[0_0_24px_rgba(34,211,238,0.18)]">
                      <circle cx="90" cy="90" r={donutRadius} fill="none" stroke={darkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)"} strokeWidth="16" />
                      <circle
                        cx="90"
                        cy="90"
                        r={donutRadius}
                        fill="none"
                        stroke={darkMode ? "#22d3ee" : "#0891b2"}
                        strokeWidth="16"
                        strokeLinecap="round"
                        strokeDasharray={donutCircumference}
                        strokeDashoffset={donutOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pt-3">
                      <p className={darkMode ? "bg-gradient-to-b from-white via-cyan-100 to-cyan-300 bg-clip-text text-5xl font-semibold leading-none text-transparent md:text-6xl" : "text-5xl font-semibold leading-none text-slate-800 md:text-6xl"}>
                        {activeBarGeneShare}%
                      </p>
                      <p className={`mt-3 max-w-[8rem] text-center text-[11px] font-medium uppercase leading-4 tracking-[0.22em] ${theme.muted}`}>
                        participação no ano
                      </p>
                    </div>
                  </div>
                  <div className="mt-5">
                    <h4 className="text-xl font-semibold">{activeBarGene.gene}</h4>
                    <p className={`mt-2 text-sm leading-6 ${theme.soft}`}>{activeBarGene.classLabel}</p>
                  </div>
                </div>
              </div>

              <div className={`rounded-[26px] border p-6 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Comparativo do ano</p>
                <div className="mt-5 space-y-4">
                  {selectedYearGeneBars.map((item) => {
                    const ratio = selectedYearMax > 0 ? (item.value / selectedYearMax) * 100 : 0;
                    const isActive = item.id === selectedGeneSeries.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setHoveredBarGeneId(item.id)}
                        onMouseLeave={() => setHoveredBarGeneId(null)}
                        onClick={() => goToGeneDetailPage(item.id)}
                        className={`w-full rounded-[20px] border p-4 text-left transition ${isActive ? theme.accentCard : theme.card}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold">{item.gene}</p>
                            <p className={`mt-1 text-xs ${theme.soft}`}>{item.classLabel}</p>
                          </div>
                          <span className="text-lg font-semibold">{item.value}</span>
                        </div>
                        <div className={`mt-3 h-2.5 overflow-hidden rounded-full ${darkMode ? "bg-white/8" : "bg-slate-200"}`}>
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(ratio, 8)}%`,
                              background: isActive
                                ? (darkMode ? "linear-gradient(90deg, rgba(34,211,238,1), rgba(99,102,241,0.8))" : "linear-gradient(90deg, rgba(8,145,178,1), rgba(59,130,246,0.75))")
                                : (darkMode ? "linear-gradient(90deg, rgba(148,163,184,0.9), rgba(100,116,139,0.5))" : "linear-gradient(90deg, rgba(148,163,184,0.95), rgba(203,213,225,0.8))"),
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-3">
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Carga do gene</p>
                <p className="mt-3 text-3xl font-semibold">{activeBarGeneValue}</p>
                <p className={`mt-2 text-sm ${theme.soft}`}>detecções fictícias em {selectedSurveillanceYear}</p>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Variação 2024–2026</p>
                <p className="mt-3 text-3xl font-semibold">{selectedGeneDelta >= 0 ? "+" : ""}{selectedGeneDelta}</p>
                <p className={`mt-2 text-sm ${selectedGeneDelta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {selectedGeneDelta >= 0 ? "tendência de crescimento" : "tendência de redução"}
                </p>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Municípios associados</p>
                <p className="mt-3 text-3xl font-semibold">{selectedGeneCases.length}</p>
                <p className={`mt-2 text-sm ${theme.soft}`}>registros demonstrativos ligados ao gene</p>
              </div>
            </div>

            <div className="mt-6 grid gap-4">
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Municípios associados ao gene em destaque</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedGeneCases.map((item) => (
                    <span key={item.id} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>
                      {item.year} · {item.city}
                    </span>
                  ))}
                </div>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Leitura estratégica</p>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>No recorte anual, {selectedGeneSeries.gene} apresenta trajetória {selectedGeneSeries.values[2].value >= selectedGeneSeries.values[1].value ? "ascendente" : "estável"} e associação fictícia com {selectedGeneSeries.highlights.join(", ")}.</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function MonitoringYearDetailPage() {
    return (
      <section id="monitoring-year-detail-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Resumo anual do monitoramento</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">{activeMonitoringYearSummary.year}</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>{activeMonitoringYearSummary.headline}</p>
            </div>
            <button type="button" onClick={goToMonitoringPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Monitoramento SC
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.96fr_1.04fr]">
          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.accentCard} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>{activeMonitoringYearSummary.badge}</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight">Panorama demonstrativo de {activeMonitoringYearSummary.year}</h3>
            <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>{activeMonitoringYearSummary.summary}</p>
            <div className={`mt-6 rounded-[24px] border p-5 ${theme.cardStrong}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Leitura estratégica</p>
              <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>{activeMonitoringYearSummary.strategicReading}</p>
            </div>
          </div>

          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Eixos One Health</p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Saúde humana</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeMonitoringYearSummary.humanFocus.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>{item}</span>)}
                </div>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Saúde animal</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeMonitoringYearSummary.animalFocus.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>{item}</span>)}
                </div>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong} md:col-span-2`}>
                <h4 className="text-lg font-semibold">Ambiente e território</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeMonitoringYearSummary.environmentFocus.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>{item}</span>)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <div className={`rounded-[28px] border p-6 ${theme.card} ${softBlueHover}`}>
            <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Patógenos</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {activeMonitoringYearSummary.pathogenFocus.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.cardStrong}`}>{item}</span>)}
            </div>
          </div>
          <div className={`rounded-[28px] border p-6 ${theme.card} ${softBlueHover}`}>
            <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Genes e marcadores</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {activeMonitoringYearSummary.geneFocus.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.cardStrong}`}>{item}</span>)}
            </div>
          </div>
          <div className={`rounded-[28px] border p-6 ${theme.card} ${softBlueHover}`}>
            <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Registros simulados</p>
            <p className="mt-4 text-4xl font-semibold">{activeMonitoringYearCases.length}</p>
            <p className={`mt-2 text-sm ${theme.soft}`}>eventos distribuídos no painel anual</p>
          </div>
        </div>

        <div className={`mt-10 rounded-[32px] border p-8 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Eventos do ano</p>
          <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {activeMonitoringYearCases.map((item) => (
              <button key={item.id} type="button" onClick={() => goToGeneDetailPage(item.geneId)} className={`rounded-[26px] border p-6 text-left transition ${theme.cardStrong} hover:-translate-y-1`}>
                <div className="flex items-center justify-between gap-3">
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{item.domain}</p>
                  <span className={`rounded-full border px-3 py-1 text-[11px] ${theme.tag}`}>{item.city}</span>
                </div>
                <h4 className="mt-4 text-xl font-semibold">{item.label}</h4>
                <p className={`mt-2 text-sm ${theme.soft}`}>{item.gene} · {item.source}</p>
                <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>{item.note}</p>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  function ServicesPage() {
    return (
      <section id="services-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Serviços & Parcerias</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Atuação institucional para hospitais, universidades e laboratórios</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Página dedicada aos serviços, colaborações e parcerias científicas do LABIO em bioinformática, genômica, vigilância molecular, modelagem estrutural e ciência de dados aplicada.
              </p>
            </div>
            <button type="button" onClick={() => goToHomeSection("home")} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para a página inicial
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {serviceAudiences.map((item) => (
            <div key={item.title} className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Público atendido</p>
              <h3 className="mt-4 text-2xl font-semibold">{item.title}</h3>
              <p className={`mt-4 leading-7 ${theme.soft}`}>{item.description}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.95fr_1.05fr]">
          <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Frentes de serviço</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Soluções em bioinformática, modelagem e vigilância molecular</h3>
            <div className="mt-6 space-y-3 text-base">
              {serviceTypes.map((service) => (
                <p key={service} className={theme.soft}>• {service}</p>
              ))}
            </div>
          </div>

          <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Acesso institucional</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Precisa processar seus dados?</h3>
            <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>{accessProtocol.description}</p>
            <div className={`mt-6 rounded-[22px] border p-5 font-mono text-sm ${theme.cardStrong}`}>{accessProtocol.ssh}</div>
            <div className="mt-6 flex flex-wrap gap-4">
              <button type="button" onClick={goToAccessRequestPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
                Abrir página de cadastro
              </button>
              <button type="button" onClick={goToPrivatePartnerPage} className={`rounded-2xl border px-6 py-3 text-sm font-semibold transition ${theme.secondaryBtn}`}>
                GPU sob demanda
              </button>
            </div>
            <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>{accessProtocol.note}</p>
          </div>
        </div>

        <div className={`mt-10 rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Parceiro privado</p>
              <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">GPU sob demanda para projetos especiais e capacidade elástica</h3>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Aba dedicada à oferta privada de computação acelerada para demandas externas, picos de processamento, IA aplicada, dinâmica molecular, docking em escala e pipelines científicos.
              </p>
              <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>{privatePartnerUpdatedAt}</p>
            </div>
            <button type="button" onClick={goToPrivatePartnerPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Abrir aba do parceiro privado
            </button>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {privatePartnerOffers.slice(0, 4).map((offer) => (
              <div key={offer.name} className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{offer.name}</p>
                <p className="mt-3 text-3xl font-semibold">R$ {offer.brlHour.toFixed(2)}</p>
                <p className={`mt-2 text-sm ${theme.soft}`}>por hora</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  function PrivatePartnerPage() {
    return (
      <section id="private-partner-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Parceiro privado</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">GPU sob demanda para projetos especiais</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Aba dedicada à contratação de capacidade computacional elástica para processamento intensivo, IA aplicada, docking, dinâmica molecular, multiômica e pipelines científicos.
              </p>
            </div>
            <button type="button" onClick={goToServicesPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Serviços & Parcerias
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.92fr_1.08fr]">
          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.accentCard} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Modelo comercial</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight">Faixa institucional de contratação</h3>
            <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>
              Os valores abaixo apresentam a tabela pública da parceria privada em R$/hora, adequada para reservas por janela de execução, orçamentos de projeto e contratações especiais.
            </p>
            <div className={`mt-6 rounded-[24px] border p-5 ${theme.cardStrong}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Atualização</p>
              <p className="mt-3 text-2xl font-semibold">Valores apresentados em R$/hora</p>
              <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>{privatePartnerUpdatedAt}</p>
              <p className={`mt-1 text-sm leading-7 ${theme.soft}`}>Preços demonstrativos para apresentação institucional, sujeitos a disponibilidade, escopo e janela de execução.</p>
            </div>
          </div>

          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Posicionamento</p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Público-alvo</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>Universidades, hospitais, empresas e grupos de pesquisa com workloads científicos, biomoleculares e analíticos.</p>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Formato</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>Cobrança por hora, pacote fechado por projeto ou janela dedicada sob consulta institucional.</p>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Casos de uso</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>IA, docking, dinâmica molecular, multiômica, genômica comparativa e cargas científicas de alto desempenho.</p>
              </div>
              <div className={`rounded-[24px] border p-5 ${theme.cardStrong}`}>
                <h4 className="text-lg font-semibold">Observação</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>A disponibilidade pode variar conforme mercado, fila operacional do parceiro e escopo contratado.</p>
              </div>
            </div>
          </div>
        </div>

        <div className={`mt-10 rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>{privatePartnerName}</p>
          <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Tabela estimada de GPUs para contratação</h3>
          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {privatePartnerOffers.map((offer) => (
              <div key={offer.name} className={`rounded-[26px] border p-6 ${theme.cardStrong}`}>
                <div className="flex items-center justify-between gap-3">
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{offer.name}</p>
                  <span className={`rounded-full border px-3 py-1 text-[11px] ${theme.tag}`}>{offer.availability} disp.</span>
                </div>
                <p className="mt-4 text-3xl font-semibold">R$ {offer.brlHour.toFixed(2)}</p>
                <p className={`mt-1 text-sm ${theme.soft}`}>por hora</p>
                <p className={`mt-4 text-sm leading-7 ${theme.soft}`}>{offer.useCase}</p>
              </div>
            ))}
          </div>
        </div>

        <div className={`mt-10 rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Contratar serviço</p>
              <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Solicite capacidade computacional sob demanda</h3>
              <p className={`mt-4 text-base leading-7 ${theme.soft}`}>
                Preencha os dados institucionais para orçamento, disponibilidade e definição da melhor GPU para seu projeto.
              </p>
            </div>
            <span className={`w-fit rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>
              Atendimento institucional
            </span>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Nome completo</span>
              <input type="text" placeholder="Seu nome completo" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>E-mail</span>
              <input type="email" placeholder="nome@instituicao.br" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-2">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Instituição, empresa ou laboratório</span>
              <input type="text" placeholder="Instituição, empresa ou laboratório" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>GPU desejada</span>
              <input type="text" placeholder="Ex.: RTX 4090, H100 ou A100" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Prazo ou janela de execução</span>
              <input type="text" placeholder="Ex.: imediato, 7 dias, 1 mês" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Carga estimada</span>
              <input type="text" placeholder="Ex.: 20 horas, 1 semana ou projeto fechado" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-1">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Tipo de workload</span>
              <input type="text" placeholder="IA, docking, dinâmica molecular, multiômica" className={`w-full rounded-2xl border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <label className="md:col-span-2">
              <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Resumo da demanda</span>
              <textarea rows={6} placeholder="Descreva o projeto, a urgência, o software ou pipeline desejado e qualquer necessidade técnica relevante." className={`w-full rounded-[24px] border px-4 py-3 outline-none transition ${theme.cardStrong}`} />
            </label>
            <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-2">
              <button type="button" className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
                Enviar solicitação
              </button>
              <p className={`text-sm leading-6 ${theme.soft}`}>
                Página demonstrativa de contratação de GPU sob demanda e serviços computacionais especiais.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function GeneDetailPage() {
    return (
      <section id="gene-detail-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Gene / marcador</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">{selectedGeneSeries.gene}</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>{selectedGeneSeries.description}</p>
            </div>
            <button type="button" onClick={goToMonitoringPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Voltar ao monitoramento</button>
          </div>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {selectedGeneSeries.values.map((item) => (
            <div key={item.year} className={`rounded-[26px] border p-6 ${theme.card} ${softBlueHover}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{item.year}</p>
              <p className="mt-3 text-4xl font-semibold">{item.value}</p>
              <p className={`mt-2 text-sm ${theme.soft}`}>detecções fictícias</p>
            </div>
          ))}
        </div>
        <div className="mt-10 grid gap-8 lg:grid-cols-[0.95fr_1.05fr]">
          <div className={`rounded-[32px] border p-8 ${theme.accentCard}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Exemplos associados</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {selectedGeneSeries.pathogenExamples.map((item) => <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.card}`}>{item}</span>)}
            </div>
          </div>
          <div className={`rounded-[32px] border p-8 ${theme.cardStrong}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Registros simulados</p>
            <div className="mt-5 space-y-3">
              {selectedGeneCases.map((item) => (
                <div key={item.id} className={`rounded-[22px] border p-4 ${theme.card}`}>
                  <p className="text-sm font-semibold">{item.year} · {item.city}</p>
                  <p className={`mt-1 text-sm ${theme.soft}`}>{item.label} · {item.source}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  function ToolsPage() {
    return (
      <section id="tools-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Ferramentas</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Catálogo computacional do laboratório</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Ambiente dedicado aos softwares, pipelines, infraestrutura, dashboards e recursos públicos usados nas rotinas analíticas do LABIO.
              </p>
            </div>
            <button type="button" onClick={() => goToHomeSection("home")} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para a página inicial
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {toolResources.map((item) => (
            <div key={item.title} className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
              <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>{item.tag}</span>
              <h3 className="mt-4 text-2xl font-semibold">{item.title}</h3>
              <p className={`mt-4 leading-7 ${theme.soft}`}>{item.description}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.95fr_1.05fr]">
          <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Software disponível</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Pipelines, modelagem molecular e análise de dados</h3>
            <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
              O catálogo reúne ferramentas para docking, dinâmica molecular, genômica, metagenômica, taxonomia, microbioma e predição estrutural com foco em uso local, servidores e workflows reprodutíveis.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {softwareStack.map((item) => (
                <span key={item} className={`rounded-full border px-3 py-2 text-xs ${theme.cardStrong}`}>
                  {item}
                </span>
              ))}
            </div>
            <button type="button" onClick={goToSoftwareHubPage} className={`mt-7 rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Abrir softwares
            </button>
          </div>

          <div className="grid gap-5">
            <button type="button" onClick={goToInfrastructurePage} className={`rounded-[28px] border p-7 text-left backdrop-blur-xl transition ${theme.card} ${softBlueHover} hover:-translate-y-1`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Infraestrutura</p>
              <h4 className="mt-3 text-2xl font-semibold">Servidores, GPUs e sequenciamento</h4>
              <p className={`mt-4 leading-7 ${theme.soft}`}>Visão da capacidade institucional de HPC, sequenciamento NGS, processamento bioinformático e suporte analítico do laboratório.</p>
            </button>
            <div className="grid gap-5 md:grid-cols-2">
              <button type="button" onClick={goToResourceHubPage} className={`rounded-[28px] border p-6 text-left backdrop-blur-xl transition ${theme.card} ${softBlueHover} hover:-translate-y-1`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Recursos públicos</p>
                <h4 className="mt-3 text-xl font-semibold">Bases e portais</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>Coleção curada de bancos e plataformas úteis para pesquisa biomolecular.</p>
              </button>
              <button type="button" onClick={goToDashboardHubPage} className={`rounded-[28px] border p-6 text-left backdrop-blur-xl transition ${theme.card} ${softBlueHover} hover:-translate-y-1`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Dashboards</p>
                <h4 className="mt-3 text-xl font-semibold">Interfaces científicas</h4>
                <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>Painéis e referências visuais para monitoramento, mapas e visualização integrada.</p>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function InfrastructurePage() {
    return (
      <section id="infrastructure-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Infraestrutura</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Sequenciamento, HPC e análise bioinformática</h2>
        </div>
        <div className="mt-10 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className={`rounded-[30px] border p-6 ${theme.card} ${softBlueHover}`}>
            <img src={MISEQ_IMAGE} alt="MiSeq 100" className="w-full rounded-[22px] object-cover" />
          </div>
          <div className="grid gap-5">
            {infrastructureCatalog.map((item) => (
              <div key={item.title} className={`rounded-[28px] border p-6 ${theme.card} ${softBlueHover}`}>
                <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{item.type}</p>
                <h3 className="mt-3 text-2xl font-semibold">{item.title}</h3>
                <div className="mt-4 space-y-2">{item.specs.map((spec) => <p key={spec} className={theme.soft}>• {spec}</p>)}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  function DatabasePage() {
    return (
      <section id="database-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Base SC</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">{databasePortal.title}</h2>
          <p className={`mt-5 max-w-4xl text-lg leading-8 ${theme.soft}`}>{databasePortal.description}</p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <div className={`rounded-[30px] border p-8 ${theme.card} ${softBlueHover}`}>
            <h3 className="text-2xl font-semibold">{databasePortal.depositTitle}</h3>
            <p className={`mt-4 leading-7 ${theme.soft}`}>{databasePortal.depositDescription}</p>
            <button type="button" onClick={goToDepositPage} className={`mt-6 rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>{databasePortal.depositLabel}</button>
          </div>
          <div className={`rounded-[30px] border p-8 ${theme.card} ${softBlueHover}`}>
            <h3 className="text-2xl font-semibold">{databasePortal.downloadTitle}</h3>
            <p className={`mt-4 leading-7 ${theme.soft}`}>{databasePortal.downloadDescription}</p>
            <button type="button" onClick={goToDownloadsPage} className={`mt-6 rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>{databasePortal.downloadLabel}</button>
          </div>
        </div>
      </section>
    );
  }

  function DepositPage() {
    return (
      <section id="deposit-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Submissão</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Depositar sequências de DNA</h2>
          <p className={`mt-5 max-w-4xl text-lg leading-8 ${theme.soft}`}>Área dedicada ao recebimento de sequências, metadados, planilhas e arquivos padronizados para fortalecimento da base molecular de Santa Catarina.</p>
        </div>
      </section>
    );
  }

  function DownloadsPage() {
    const categories = [
      { title: "WGS", items: ["genomas montados", "FASTA de referência", "matrizes de genes", "anotações funcionais"] },
      { title: "Metagenômica", items: ["tabelas de abundância", "relatórios taxonômicos", "perfis 16S", "saídas shotgun"] },
      { title: "Planilhas e relatórios", items: ["metadados", "resumos analíticos", "relatórios padronizados", "pacotes suplementares"] },
    ];
    return (
      <section id="downloads-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Acesso aos arquivos</p>
          <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Baixe conjuntos de dados, referências e materiais processados</h2>
          <p className={`mt-5 max-w-4xl text-lg leading-8 ${theme.soft}`}>Área dedicada para disponibilização de sequências, planilhas, arquivos processados, matrizes, relatórios e pacotes de apoio associados à base genômica estadual.</p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {categories.map((category) => (
            <div key={category.title} className={`rounded-[30px] border p-7 ${theme.card} ${softBlueHover}`}>
              <h3 className="text-2xl font-semibold">{category.title}</h3>
              <div className="mt-5 space-y-2">{category.items.map((item) => <p key={item} className={theme.soft}>• {item}</p>)}</div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function SoftwareHubPage() {
    return (
      <section id="software-hub-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Software hub</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Catálogo de softwares e tutoriais</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Explore os ambientes computacionais do laboratório organizados por categoria, com aplicações principais e tutoriais estruturados para uso em servidor.
              </p>
            </div>
            <button type="button" onClick={goToToolsPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Ferramentas
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {softwareCatalog.map((software) => (
            <button key={software.id} type="button" onClick={() => goToSoftwareDetailPage(software.id)} className={`rounded-[30px] border p-7 text-left transition backdrop-blur-xl ${theme.card} ${softBlueHover} hover:-translate-y-1`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{software.category}</p>
              <h3 className="mt-4 text-2xl font-semibold">{software.name}</h3>
              <p className={`mt-4 leading-7 ${theme.soft}`}>{software.summary}</p>
              <p className="mt-5 text-sm font-semibold underline underline-offset-4">Abrir tutorial</p>
            </button>
          ))}
        </div>
      </section>
    );
  }

  function SoftwareDetailPage() {
    const software = softwareCatalog.find((item) => item.id === selectedSoftwareId) || softwareCatalog[0];
    const copyTutorial = async (content: string, key: string) => {
      try {
        await navigator.clipboard.writeText(content);
        setCopiedTutorialKey(key);
        setTimeout(() => setCopiedTutorialKey((current) => (current === key ? null : current)), 1600);
      } catch {}
    };
    return (
      <section id="software-detail-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>{software.category}</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">{software.name}</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>{software.summary}</p>
            </div>
            <button type="button" onClick={goToSoftwareHubPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Voltar ao catálogo</button>
          </div>
        </div>
        <div className="mt-10 grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div className={`rounded-[30px] border p-7 ${theme.accentCard}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Aplicações principais</p>
            <div className="mt-5 space-y-2">{software.applications.map((item) => <p key={item} className={theme.soft}>• {item}</p>)}</div>
          </div>
          <div className="space-y-4">
            {software.tutorial.map((step, index) => {
              const key = `${software.id}-${index}`;
              return (
                <TutorialStepCard
                  key={key}
                  step={step}
                  index={index}
                  softwareId={software.id}
                  darkMode={darkMode}
                  isOpen={openTutorialKey === key}
                  isCopied={copiedTutorialKey === key}
                  onToggle={() => setOpenTutorialKey((current) => (current === key ? null : key))}
                  onCopy={copyTutorial}
                />
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  function ResourceHubPage() {
    return (
      <section id="resource-hub-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Recursos públicos</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Bases e portais para bioinformática</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Coleção de bases, portais e plataformas úteis para genômica, microbiologia, virologia, química computacional e análise multiômica.
              </p>
            </div>
            <button type="button" onClick={goToToolsPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Ferramentas
            </button>
          </div>
        </div>
        <div className="mt-10 space-y-6">
          {publicResourcesCatalog.map((category) => (
            <div key={category.title} className={`rounded-[30px] border p-7 ${theme.card} ${softBlueHover}`}>
              <h3 className="text-2xl font-semibold">{category.title}</h3>
              <p className={`mt-3 leading-7 ${theme.soft}`}>{category.description}</p>
              <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {category.links.map((link) => (
                  <a key={link.name} href={link.url} target="_blank" rel="noreferrer" className={`rounded-[22px] border p-4 ${theme.cardStrong}`}>
                    <p className="font-semibold underline underline-offset-4">{link.name}</p>
                    <p className={`mt-2 text-sm leading-6 ${theme.soft}`}>{link.note}</p>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function DashboardHubPage() {
    return (
      <section id="dashboard-hub-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Dashboards</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Catálogo de interfaces e painéis científicos</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>
                Referências para construção de interfaces modernas em monitoramento genômico, One Health, microbioma, estrutura proteica e integração multiômica.
              </p>
            </div>
            <button type="button" onClick={goToToolsPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Ferramentas
            </button>
          </div>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {dashboardCatalog.map((item) => (
            <a key={item.title} href={item.linkUrl} target="_blank" rel="noreferrer" className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>{item.subtitle}</p>
              <h3 className="mt-4 text-2xl font-semibold">{item.title}</h3>
              <p className={`mt-4 leading-7 ${theme.soft}`}>{item.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {item.stack.map((stack) => <span key={stack} className={`rounded-full border px-3 py-2 text-xs ${theme.cardStrong}`}>{stack}</span>)}
              </div>
              <p className="mt-5 text-sm font-semibold underline underline-offset-4">{item.linkLabel}</p>
            </a>
          ))}
        </div>
      </section>
    );
  }

  function AccessRequestPage() {
    return (
      <section id="access-request-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-4xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Cadastro institucional</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">{accessProtocol.title}</h2>
              <p className={`mt-5 max-w-4xl text-lg leading-8 ${theme.soft}`}>{accessProtocol.description}</p>
            </div>
            <button type="button" onClick={goToServicesPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
              Voltar para Serviços & Parcerias
            </button>
          </div>
          <div className={`mt-6 rounded-[22px] border p-5 font-mono text-sm ${theme.cardStrong}`}>{accessProtocol.ssh}</div>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[0.92fr_1.08fr]">
          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.accentCard} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Solicitação de acesso</p>
            <h3 className="mt-4 text-3xl font-semibold tracking-tight">Ambiente institucional do laboratório</h3>
            <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>
              Esta página centraliza pedidos de acesso ao ambiente computacional do LABIO para processamento de dados, análises reprodutíveis e execução de pipelines especializados.
            </p>
            <div className={`mt-6 rounded-[24px] border p-5 ${theme.cardStrong}`}>
              <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Condições gerais</p>
              <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>{accessProtocol.note}</p>
              <p className={`mt-3 text-sm leading-7 ${theme.soft}`}>{accessProtocol.formHint}</p>
            </div>
          </div>

          <div className={`rounded-[32px] border p-8 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
            <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Formulário institucional</p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <label>
                <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Nome completo</span>
                <input type="text" placeholder="Seu nome completo" className={`w-full rounded-2xl border px-4 py-3 ${theme.cardStrong}`} />
              </label>
              <label>
                <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>E-mail</span>
                <input type="email" placeholder="nome@instituicao.br" className={`w-full rounded-2xl border px-4 py-3 ${theme.cardStrong}`} />
              </label>
              <label>
                <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Instituição</span>
                <input type="text" placeholder="Instituição" className={`w-full rounded-2xl border px-4 py-3 ${theme.cardStrong}`} />
              </label>
              <label>
                <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Tipo de dado</span>
                <input type="text" placeholder="WGS, RNA-seq, 16S, shotgun..." className={`w-full rounded-2xl border px-4 py-3 ${theme.cardStrong}`} />
              </label>
              <label className="md:col-span-2">
                <span className={`mb-2 block text-sm font-medium ${theme.soft}`}>Prazo e resumo da demanda</span>
                <textarea rows={6} placeholder="Descreva prazo, volume de dados, pipeline e necessidade institucional." className={`w-full rounded-[24px] border px-4 py-3 ${theme.cardStrong}`} />
              </label>
              <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-2">
                <button type="button" className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Enviar cadastro</button>
                <p className={`text-sm leading-6 ${theme.soft}`}>Solicitação demonstrativa para ativação de acesso institucional ao ambiente computacional.</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function TeamPage() {
    return (
      <section id="team-page" className="mx-auto max-w-7xl px-6 py-16 md:py-24">
        <div className={`rounded-[36px] border p-8 backdrop-blur-xl md:p-12 ${theme.card}`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Equipe LABIO</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight md:text-6xl">Página institucional da equipe e rede de pesquisadores</h2>
              <p className={`mt-5 text-lg leading-8 ${theme.soft}`}>Aqui você encontra a composição acadêmica do laboratório, com organização por nível de formação e atuação científica.</p>
            </div>
            <button type="button" onClick={() => goToHomeSection("home")} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Voltar para a página inicial</button>
          </div>
        </div>

        <div className="mt-10 space-y-10">
          {teamGroups.map((group) => {
            const members = team.filter((member) => group.matcher(member.role));
            if (members.length === 0) return null;
            return (
              <div key={group.title}>
                <div className="mb-6 flex items-center justify-between gap-4">
                  <div>
                    <p className={`text-sm uppercase tracking-[0.25em] ${theme.muted}`}>Categoria</p>
                    <h3 className="mt-2 text-2xl font-semibold md:text-3xl">{group.title}</h3>
                  </div>
                  <span className={`rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>{members.length} integrante{members.length > 1 ? "s" : ""}</span>
                </div>
                <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {members.map((member) => (
                    <div key={member.name} className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
                      {member.photo ? (
                    <img
                      src={member.photo}
                      alt={member.name}
                      className="mb-5 h-24 w-24 rounded-2xl object-cover"
                    />
                  ) : (
                    <div className={`mb-5 h-16 w-16 rounded-2xl bg-gradient-to-br ${theme.avatar}`} />
                  )}
                      <h4 className="text-xl font-semibold">{member.name}</h4>
                      <p className={`mt-2 text-sm uppercase tracking-[0.2em] ${theme.muted}`}>{member.role}</p>
                      <p className={`mt-4 leading-7 ${theme.soft}`}>{member.bio}</p>
                      <div className="mt-4 flex flex-wrap gap-4">
                    {member.lattes && (
                      <a href={member.lattes} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium underline underline-offset-4">
                        Currículo Lattes
                      </a>
                    )}
                    {member.linkedin && (
                      <a href={member.linkedin} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium underline underline-offset-4">
                        LinkedIn
                      </a>
                    )}
                  </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div className={`min-h-screen transition-colors duration-500 ${theme.page}`}>
      <div className={`absolute inset-0 -z-10 ${theme.bg}`} />

      <header className={`sticky top-0 z-50 border-b backdrop-blur-xl transition-colors duration-500 ${theme.header}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <DynamicLabioLogo compact />
          <div className="flex items-center gap-4">
            <nav className={`hidden items-center gap-6 text-sm md:flex ${theme.nav}`}>
              <button type="button" onClick={() => goToHomeSection("home")}>Home</button>
              <button type="button" onClick={() => goToHomeSection("about")}>Sobre</button>
                            <button type="button" onClick={goToMonitoringPage}>Monitoramento SC</button>
              <button type="button" onClick={goToTeamPage}>Equipe</button>
              <button type="button" onClick={goToProjectsPage}>Projetos</button>
              <button type="button" onClick={goToServicesPage}>Serviços & Parcerias</button>
              <button type="button" onClick={() => goToHomeSection("github")}>GitHub</button>
              <button type="button" onClick={goToToolsPage}>Ferramentas</button>
              <button type="button" onClick={() => goToHomeSection("contact")}>Contato</button>
            </nav>
            <button onClick={() => setDarkMode(!darkMode)} className={`rounded-2xl border px-4 py-2 text-sm font-medium transition ${theme.card}`}>{darkMode ? "☀️ Claro" : "🌙 Escuro"}</button>
          </div>
        </div>
      </header>

      {activePage === "home" && (
        <>
          <section id="home" className="mx-auto max-w-7xl px-6 pb-16 pt-20 md:pb-24 md:pt-28">
            <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
              <div>
                <div className={`inline-flex items-center rounded-full border px-4 py-2 text-xs font-medium uppercase tracking-[0.25em] ${theme.pill}`}>Genômica • Virologia • Metagenômica • Biologia Estrutural</div>
                <h2 className="mt-4 max-w-4xl text-5xl font-semibold leading-tight tracking-tight md:text-7xl min-h-[3.5em]">{typedHeadline}<span className="typing-cursor">|</span></h2>
                <p className={`mt-4 max-w-3xl text-lg leading-8 md:text-xl ${theme.soft}`}>Laboratório institucional de bioinformática, biologia molecular, epidemiologia molecular, genômica comparativa, modelagem estrutural e vigilância científica aplicada em Santa Catarina.</p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <button type="button" onClick={goToMonitoringPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Ver mapa de SC</button>
                  <button type="button" onClick={() => goToHomeSection("contact")} className={`rounded-2xl border px-6 py-3 text-sm font-semibold transition ${theme.secondaryBtn}`}>Contato institucional</button>
                </div>
              </div>
              <div className="grid gap-4">
                <div className={`rounded-[28px] border p-6 shadow-2xl backdrop-blur-xl ${theme.cardStrong}`}>
                  <p className={`text-sm uppercase tracking-[0.25em] ${theme.muted}`}>Foco atual</p>
                  <h3 className="mt-3 text-2xl font-semibold">Pesquisa integrada e reprodutível</h3>
                  <p className={`mt-4 leading-7 ${theme.soft}`}>Do sequenciamento genético ao docking molecular e à modelagem estrutural, o laboratório conecta diferentes camadas de análise em pipelines robustos e escaláveis.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {stats.map((item) => (
                    <div key={item.label} className={`rounded-[24px] border p-5 backdrop-blur-xl ${theme.card}`}>
                      <p className="text-3xl font-semibold">{item.value}</p>
                      <p className={`mt-2 text-sm ${theme.soft}`}>{item.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section id="about" className="mx-auto max-w-7xl px-6 py-14 md:py-20">
            <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Sobre o laboratório</p>
                <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Infraestrutura científica para bioinformática aplicada</h3>
                <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>O laboratório desenvolve e aplica métodos computacionais em virologia, microbiologia, genômica comparativa, metagenômica e biologia estrutural.</p>
                <p className={`mt-4 text-lg leading-8 ${theme.soft}`}>A atuação do grupo envolve colaboração interinstitucional, formação de pesquisadores, desenvolvimento de recursos computacionais e integração entre diferentes escalas da biologia.</p>
              </div>
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Parcerias</p>
                <h3 className="mt-4 text-2xl font-semibold">Rede colaborativa</h3>
                <div className="mt-6 flex flex-wrap gap-3">{partners.map((partner) => <span key={partner} className={`rounded-full border px-4 py-2 text-sm ${theme.card}`}>{partner}</span>)}</div>
                <div className="mt-8 space-y-3">
                  <p className={`text-xs uppercase tracking-[0.24em] ${theme.muted}`}>Laboratórios associados</p>
                  {associatedLabs.map((lab) => (
                    <div key={lab.name} className={`rounded-2xl border p-4 ${theme.card}`}>
                      <p className="text-sm font-semibold">{lab.name}</p>
                      <p className={`mt-1 text-sm ${theme.soft}`}>{lab.short}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {researchAreas.map((area) => (
                <div key={area.title} className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
                  <p className={`text-xs uppercase tracking-[0.22em] ${theme.muted}`}>Área de atuação</p>
                  <h4 className="mt-4 text-2xl font-semibold">{area.title}</h4>
                  <p className={`mt-4 leading-7 ${theme.soft}`}>{area.description}</p>
                </div>
              ))}
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr]">
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Atuação científica</p>
                <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Linhas de pesquisa integradas à infraestrutura do laboratório</h3>
                <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>As linhas de atuação do LABIO articulam sequenciamento de nova geração, análise reprodutível, modelagem molecular, imunoinformática, metagenômica e interpretação biológica com foco translacional e regional.</p>
              </div>
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Conexões institucionais</p>
                <h3 className="mt-4 text-2xl font-semibold">Pesquisa, infraestrutura e colaboração</h3>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button type="button" onClick={goToMonitoringPage} className={`rounded-full border px-4 py-2 text-sm transition ${theme.card}`}>Monitoramento SC</button>
                  <button type="button" onClick={goToToolsPage} className={`rounded-full border px-4 py-2 text-sm transition ${theme.card}`}>Ferramentas</button>
                  <button type="button" onClick={goToProjectsPage} className={`rounded-full border px-4 py-2 text-sm transition ${theme.card}`}>Projetos</button>
                  <button type="button" onClick={goToServicesPage} className={`rounded-full border px-4 py-2 text-sm transition ${theme.card}`}>Serviços & Parcerias</button>
                  <button type="button" onClick={() => goToHomeSection("github")} className={`rounded-full border px-4 py-2 text-sm transition ${theme.card}`}>GitHub</button>
                </div>
              </div>
            </div>
          </section>

          <section id="team" className="mx-auto max-w-7xl px-6 py-14 md:py-20">
            <div className="mb-10 max-w-3xl">
              <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Equipe</p>
              <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Pesquisadores e liderança científica</h3>
            </div>
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {featuredTeamNames
                .map((name) => team.find((member) => member.name === name))
                .filter(Boolean)
                .map((member) => (
                <div key={member.name} className={`rounded-[30px] border p-7 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
                  {member.photo ? (
                    <img
                      src={member.photo}
                      alt={member.name}
                      className="mb-5 h-24 w-24 rounded-2xl object-cover"
                    />
                  ) : (
                    <div className={`mb-5 h-16 w-16 rounded-2xl bg-gradient-to-br ${theme.avatar}`} />
                  )}
                  <h4 className="text-xl font-semibold">{member.name}</h4>
                  <p className={`mt-2 text-sm uppercase tracking-[0.2em] ${theme.muted}`}>{member.role}</p>
                  <p className={`mt-4 leading-7 ${theme.soft}`}>{member.bio}</p>
                  <div className="mt-4 flex flex-wrap gap-4">
                    {member.lattes && (
                      <a href={member.lattes} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium underline underline-offset-4">
                        Currículo Lattes
                      </a>
                    )}
                    {member.linkedin && (
                      <a href={member.linkedin} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium underline underline-offset-4">
                        LinkedIn
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section id="github" className="mx-auto max-w-7xl px-6 py-14 md:py-20">
            <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>GitHub</p>
                <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Código aberto, repositórios e infraestrutura científica</h3>
                <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>Esta aba reúne pipelines, scripts, dashboards, documentação técnica e materiais de apoio para ciência reprodutível.</p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <a href="https://github.com/BioinformaticaUDESC" target="_blank" rel="noreferrer" className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>Abrir GitHub oficial</a>
                  <button type="button" onClick={goToProjectsPage} className={`rounded-2xl border px-6 py-3 text-sm font-semibold transition ${theme.secondaryBtn}`}>Ver projetos conectados</button>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">{githubResources.map((item) => {
                const isDashboardCard = item.title === "Dashboards e Visualização";
                const CardTag = isDashboardCard ? "button" : "div";
                return (
                  <CardTag
                    key={item.title}
                    {...(isDashboardCard ? { type: "button", onClick: goToDashboardHubPage } : {})}
                    className={`rounded-[28px] border p-6 backdrop-blur-xl text-left transition ${theme.card} ${softBlueHover} ${isDashboardCard ? "hover:-translate-y-1" : ""}`}
                  >
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] ${theme.tag}`}>{item.tag}</span>
                    <h4 className="mt-4 text-xl font-semibold">{item.title}</h4>
                    <p className={`mt-3 leading-7 ${theme.soft}`}>{item.description}</p>
                    {isDashboardCard && (
                      <p className="mt-4 text-sm font-semibold underline underline-offset-4">Abrir catálogo de dashboards</p>
                    )}
                  </CardTag>
                );
              })}</div>
            </div>
          </section>

          <section id="services-home" className="mx-auto max-w-7xl px-6 py-14 md:py-20">
            <div className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr]">
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Serviços & Parcerias</p>
                <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Apoio a hospitais, universidades, laboratórios e projetos institucionais</h3>
                <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>
                  O LABIO oferece suporte em bioinformática, genômica, vigilância molecular, modelagem estrutural, processamento de dados e desenvolvimento de pipelines científicos reprodutíveis.
                </p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <button type="button" onClick={goToServicesPage} className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${theme.primaryBtn}`}>
                    Abrir página institucional
                  </button>
                  <button type="button" onClick={goToPrivatePartnerPage} className={`rounded-2xl border px-6 py-3 text-sm font-semibold transition ${theme.secondaryBtn}`}>
                    GPU sob demanda
                  </button>
                  <button type="button" onClick={goToAccessRequestPage} className={`rounded-2xl border px-6 py-3 text-sm font-semibold transition ${theme.secondaryBtn}`}>
                    Solicitar serviço
                  </button>
                </div>
              </div>
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Principais frentes</p>
                <div className="mt-6 space-y-3 text-base">
                  <p className={theme.soft}>• Vigilância genômica e epidemiologia molecular.</p>
                  <p className={theme.soft}>• Metagenômica, RNA-seq, WGS e pipelines analíticos.</p>
                  <p className={theme.soft}>• Docking molecular, dinâmica molecular e modelagem estrutural.</p>
                  <p className={theme.soft}>• Treinamentos, consultoria técnica e integração institucional.</p>
                </div>
              </div>
            </div>
          </section>

          <section id="contact" className="mx-auto max-w-7xl px-6 pb-20 pt-14 md:pb-28 md:pt-20">
            <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.card} ${softBlueHover}`}>
                <p className={`text-sm uppercase tracking-[0.28em] ${theme.muted}`}>Contato</p>
                <h3 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">Fale com o laboratório</h3>
                <p className={`mt-6 text-lg leading-8 ${theme.soft}`}>Para colaborações, oportunidades acadêmicas, projetos institucionais ou parcerias científicas, entre em contato com a coordenação e os pesquisadores do grupo.</p>
              </div>
              <div className={`rounded-[32px] border p-8 backdrop-blur-xl md:p-10 ${theme.accentCard} ${softBlueHover}`}>
                <div className="space-y-5">
                  <div>
                    <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Proposta e desenvolvimento</p>
                    <p className="mt-2 text-lg font-medium">Juan Philippe Teixeira</p>
                    <p className={`mt-1 ${theme.soft}`}>juan.bioinformatics@gmail.com</p>
                    <p className="mt-4 text-lg font-medium">Daniel Ferreira de Lima Neto</p>
                    <p className={`mt-1 ${theme.soft}`}>danielviro@gmail.com</p>
                  </div>

                  <div>
                    <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Coordenação</p>
                    <p className="mt-2 text-lg font-medium">Miklos Maximiliano Bajay</p>
                    <p className={`mt-1 ${theme.soft}`}>miklos.bajay@udesc.br</p>
                  </div>

                  <div>
                    <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Contato oficial</p>
                    <p className="mt-2 text-lg font-medium">LABIO — Orçamentos, parcerias e projetos</p>
                    <p className={`mt-1 ${theme.soft}`}>biodiversidadeudesc@gmail.com</p>
                  </div>

                  <div>
                    <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Instituição</p>
                    <p className="mt-2 text-lg font-medium">UDESC — LABIO</p>
                    <p className={`mt-1 ${theme.soft}`}>http://labioudesc.com/</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

            {activePage === "projects" && <ProjectsPage />}
      {activePage === "services" && <ServicesPage />}
      {activePage === "privatePartner" && <PrivatePartnerPage />}
      {activePage === "monitoring" && <MonitoringPage />}
      {activePage === "monitoringYearDetail" && <MonitoringYearDetailPage />}
      {activePage === "geneDetail" && <GeneDetailPage />}
      {activePage === "tools" && <ToolsPage />}
      {activePage === "infrastructure" && <InfrastructurePage />}
      {activePage === "database" && <DatabasePage />}
      {activePage === "deposit" && <DepositPage />}
      {activePage === "downloads" && <DownloadsPage />}
      {activePage === "softwareHub" && <SoftwareHubPage />}
      {activePage === "softwareDetail" && <SoftwareDetailPage />}
      {activePage === "resourceHub" && <ResourceHubPage />}
      {activePage === "dashboardHub" && <DashboardHubPage />}
      {activePage === "accessRequest" && <AccessRequestPage />}
      {activePage === "team" && <TeamPage />}

      <footer className={`relative overflow-hidden border-t ${theme.footer}`}>
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -bottom-24 left-8 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="absolute -right-10 top-0 h-52 w-52 rounded-full bg-indigo-500/10 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 py-14 md:py-20">
          <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
            <div>
              <p className={`text-xs font-semibold uppercase tracking-[0.35em] ${theme.muted}`}>
                UDESC - CERES - Laboratório de Bioinformática
              </p>
              <div className="mt-5 max-w-4xl">
                <h3 className={`text-6xl font-semibold tracking-tight md:text-8xl ${darkMode ? "text-white" : "text-slate-900"}`}>
                  LABIO
                </h3>
                <p className={`mt-4 max-w-2xl text-base leading-7 ${theme.soft}`}>
                  R. Cel. Fernandes Martins, 270 - Progresso, Laguna - SC, 88790-000
                </p>
                <p className={`mt-1 max-w-2xl text-base leading-7 ${theme.soft}`}>
                  Telefone: (48) 3647-7900
                </p>
                <p className={`mt-5 max-w-2xl text-base leading-7 ${theme.soft}`}>
                  Plataforma institucional de bioinformática, epidemiologia molecular, genômica comparativa, modelagem estrutural e vigilância científica aplicada em Santa Catarina.
                </p>
              </div>
            </div>
            <div className="grid gap-6 md:grid-cols-[0.9fr_1.1fr]">
              <div className={`rounded-[28px] border p-6 backdrop-blur-xl ${theme.card} ${softBlueHover}`}>
                <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Navegação</p>
                <div className="mt-4 grid gap-2 text-sm">
                  <button type="button" onClick={() => goToHomeSection("about")} className="text-left opacity-80 hover:opacity-100">Sobre</button>
                  <button type="button" onClick={goToMonitoringPage} className="text-left opacity-80 hover:opacity-100">Monitoramento SC</button>
                  <button type="button" onClick={goToProjectsPage} className="text-left opacity-80 hover:opacity-100">Projetos</button>
                  <button type="button" onClick={goToServicesPage} className="text-left opacity-80 hover:opacity-100">Serviços & Parcerias</button>
                  <button type="button" onClick={() => goToHomeSection("github")} className="text-left opacity-80 hover:opacity-100">GitHub</button>
                  <button type="button" onClick={goToToolsPage} className="text-left opacity-80 hover:opacity-100">Ferramentas</button>
                </div>
              </div>
              <div className={`rounded-[28px] border p-6 backdrop-blur-xl min-h-[230px] ${theme.card}`}>
                <p className={`text-xs uppercase tracking-[0.25em] ${theme.muted}`}>Identidade digital</p>
                <div className="mt-4 space-y-3 text-sm">
                  <p className="font-medium">http://labioudesc.com/</p>
                  <a
                    href="https://github.com/BioinformaticaUDESC"
                    target="_blank"
                    rel="noreferrer"
                    className="block break-all font-medium underline underline-offset-4"
                  >
                    github.com/BioinformaticaUDESC
                  </a>
                  <p className={theme.soft}>biodiversidadeudesc@gmail.com</p>
                  <p className={theme.soft}>miklos.bajay@udesc.br</p>
                  <p className={theme.soft}>juan.bioinformatics@gmail.com</p>
                  <p className={theme.soft}>danielviro@gmail.com</p>
                </div>
              </div>
            </div>
          </div>
          <div className={`mt-10 flex flex-col gap-3 border-t pt-6 text-sm md:flex-row md:items-center md:justify-between ${darkMode ? "border-white/10" : "border-slate-200"}`}>
            <p>© 2026 LABIO — UDESC.</p>
            <p>http://labioudesc.com/ · Pesquisa, colaboração e desenvolvimento computacional em ciências biológicas.</p>
          </div>
        </div>
      </footer>

      <style jsx global>{`
        @keyframes typingBlink {
          0%, 49% { opacity: 1; }
          50%, 100% { opacity: 0; }
        }
        .typing-cursor {
          display: inline-block;
          margin-left: 0.08em;
          animation: typingBlink 0.9s step-end infinite;
        }
        @keyframes virusPulse {
          0% { transform: scale(0.9); opacity: 0.25; transform-origin: center; }
          70% { transform: scale(1.35); opacity: 0.05; transform-origin: center; }
          100% { transform: scale(1.5); opacity: 0; transform-origin: center; }
        }
        .virus-pulse {
          animation: virusPulse 2.2s ease-out infinite;
        }
      `}</style>
    </div>
  );
}
