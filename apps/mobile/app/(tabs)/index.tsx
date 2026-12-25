import {
  nativeDockingTest,
  cppDockingTest,
  realDockingTest,
  isLabioDockingAvailable
} from '../../modules/labio-docking';
import i18n from '../../lib/i18n';
import { useTranslation } from 'react-i18next';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  SafeAreaView, ScrollView, View, Text, StyleSheet, Pressable,
  TextInput, Switch, StatusBar, Platform, Animated, Share, Alert,
  PermissionsAndroid, AppState, Linking
} from 'react-native';
import { Ionicons, MaterialCommunityIcons, FontAwesome } from '@expo/vector-icons';
import Svg, { Polygon, Line, Circle } from 'react-native-svg';
import * as Device from 'expo-device';
import * as Battery from 'expo-battery';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { File, Paths } from 'expo-file-system';
import {
  runFastpTask,
  isLabioFastpAvailable
} from '../../modules/labio-fastp';
import {
  runBlastTask,
  isLabioBlastAvailable
} from '../../modules/labio-blast';
import {
  runMmseqsEasySearchTask,
  isLabioMmseqsAvailable
} from '../../modules/labio-mmseqs';
import {
  runMafftTask,
  isLabioMafftAvailable
} from '../../modules/labio-mafft';
import {
  runMuscleTask,
  isLabioMuscleAvailable
} from '../../modules/labio-muscle';
import {
  runClustaloTask,
  isLabioClustaloAvailable
} from '../../modules/labio-clustalo';
import {
  runMinimap2Task,
  isLabioMinimap2Available
} from '../../modules/labio-minimap2';
import {
  runSamtoolsTask,
  isLabioSamtoolsAvailable
} from '../../modules/labio-samtools';
import {
  runBcftoolsTask,
  isLabioBcftoolsAvailable
} from '../../modules/labio-bcftools';
import {
  runBedtoolsTask,
  isLabioBedtoolsAvailable
} from '../../modules/labio-bedtools';
import {
  runSeqKitTask,
  isLabioSeqKitAvailable
} from '../../modules/labio-seqkit';
import {
  runFeatureCountsTask,
  isLabioFeatureCountsAvailable
} from '../../modules/labio-featurecounts';
import {
  runIqTreeTask,
  isLabioIqTreeAvailable
} from '../../modules/labio-iqtree';
import {
  runFreeSasaTask,
  isLabioFreeSasaAvailable
} from '../../modules/labio-freesasa';
import {
  runOpenBabelTask,
  isLabioOpenBabelAvailable
} from '../../modules/labio-openbabel';
import {
  runGromacsTask,
  isLabioGromacsAvailable
} from '../../modules/labio-gromacs';
import {
  runHyphyTask,
  isLabioHyphyAvailable
} from '../../modules/labio-hyphy';
import {
  runBiopythonTask,
  runSpadesTask,
  isLabioPythonAvailable
} from '../../modules/labio-python';
import {
  getLabioAvailableProcessors,
  runLabioMlInference
} from '../../modules/labio-ml';
import {
  startLabioBackground,
  stopLabioBackground,
  addLabioBackgroundTickListener
} from '../../modules/labio-background';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  GoogleSignin,
  isSuccessResponse
} from '@react-native-google-signin/google-signin';


const LABIO_API = 'https://api.labio.network';
const MOBILE_CAPABILITIES = [
  'mobile-basic','cpu-job','docking','fastp',
  'blastn','blastp','blastx','tblastn','tblastx','psiblast',
  'megablast','dc-megablast','blastn-short','blastp-short',
  'mmseqs2','mafft','muscle','clustalo','seqkit','featurecounts','iqtree2','minimap2','samtools','bcftools','bedtools','freesasa','openbabel','gromacs','hyphy',
  'spades','biopython','ml-inference'
];
const nativeFetch = globalThis.fetch.bind(globalThis);
let labioAccessTokenCache:string|null|undefined;

async function getLabioAccessToken():Promise<string|null>{
  if(labioAccessTokenCache!==undefined) return labioAccessTokenCache;
  labioAccessTokenCache=await AsyncStorage.getItem('labio_access_token');
  return labioAccessTokenCache;
}

function rememberLabioAccessToken(token:string|null){
  labioAccessTokenCache=token;
}

async function labioApiFetch(
  input:any,
  init:any={}
){
  const url=String(input);
  if(url.startsWith(LABIO_API)){
    const headers=new Headers(init.headers || {});
    const token=headers.has('Authorization') ? null : await getLabioAccessToken();
    if(token) headers.set('Authorization',`Bearer ${token}`);
    init={...init,headers};
  }
  if(init.signal) return nativeFetch(input,init);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    return await nativeFetch(input,{...init,signal:controller.signal});
  }finally{
    clearTimeout(timeout);
  }
}

async function cleanupJobArtifacts(job:any):Promise<void>{
  const safeJobId=String(job?.id || '').replace(/[^a-zA-Z0-9_-]/g,'_');
  if(!safeJobId){
    return;
  }

  const names=[
    `labio_${safeJobId}_R1.fastq`,
    `labio_${safeJobId}_R2.fastq`,
    `labio_${safeJobId}_R1.fastp.fastq`,
    `labio_${safeJobId}_R2.fastp.fastq`,
    `labio_${safeJobId}_fastp.json`,
    `labio_${safeJobId}_fastp.html`
  ];

  for(const name of names){
    try{
      const file=new File(Paths.cache,name);
      if(file.exists){
        file.delete();
      }
    }catch(err:any){
      console.warn('[LABIO CLEANUP] falha ao remover',name,err?.message || err);
    }
  }
}
const GOOGLE_WEB_CLIENT_ID=
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  '811242028479-52nomca08fqh6epvtm4cc92lrt6j1uip.apps.googleusercontent.com';

GoogleSignin.configure({
  webClientId:GOOGLE_WEB_CLIENT_ID,
  scopes:['profile','email']
});

type LabioNode = {
  id: string;
  name: string;
  platform: string;
  architecture: string;
  cpu_threads: number;
  share_cpu_threads?: number | null;
  memory_mb: number;
  status: string;
  last_heartbeat: string;
  current_job_id?: string | null;
};

const C = {
  navy:'#08245C', teal:'#0DA79A', green:'#19B97C', bg:'#F8FAFB',
  white:'#FFF', muted:'#68758C', border:'#E5EAF0', red:'#F0515C',
  orange:'#F5A11A', mint:'#ECF8F5', blue:'#2563EB', purple:'#7C3AED',
  pink:'#DB2777', cyan:'#0891B2', amber:'#D97706'
};

type ThemeController = {
  dark: boolean;
  setDark: (v:boolean)=>void;
};

const ThemeContext = React.createContext<ThemeController>({
  dark:false,
  setDark:()=>{}
});

function useTheme() {
  return React.useContext(ThemeContext);
}

function themeColors(dark:boolean) {
  return dark ? {
    bg:'#0B1220',
    surface:'#121C2B',
    surface2:'#172335',
    text:'#EAF0F7',
    muted:'#9AA8BA',
    border:'#25344A',
    soft:'#123431',
    input:'#0F1A2A',
    tab:'#111C2D',
    tagBlue:'#172B46',
    tagGreen:'#12362F',
    tagOrange:'#3A2A12',
    tagRed:'#3A1E25',
  } : {
    bg:C.bg,
    surface:C.white,
    surface2:'#FFFFFF',
    text:C.navy,
    muted:C.muted,
    border:C.border,
    soft:C.mint,
    input:'#FFFFFF',
    tab:'#FFFFFF',
    tagBlue:'#EDF3FF',
    tagGreen:'#E8F7F3',
    tagOrange:'#FFF0DA',
    tagRed:'#FFE4E6',
  };
}


type Screen =
  | 'welcome' | 'login' | 'register' | 'forgot' | 'device-consent'
  | 'registration-welcome'
  | 'home' | 'jobs' | 'jobs-help' | 'job' | 'complete' | 'credits'
  | 'history' | 'node' | 'settings' | 'menu' | 'notifications'
  | 'profile' | 'security' | 'email' | 'data'
  | 'battery' | 'appearance' | 'language'
  | 'legal' | 'terms' | 'privacy' | 'distributed-consent';

const LEGAL_VERSION='2026-08-23';
const DEVICE_LEGAL_KEY=`labio_device_legal_${LEGAL_VERSION}`;
const NOTIFICATION_PERMISSION_KEY='labio_notification_permission_requested';
const DAILY_NOTIFICATION_IDS_KEY='labio_daily_notification_ids';
const DAILY_NOTIFICATION_COPY={
  'pt-BR':['⚡ Ative seu dispositivo LABIO','Abra o LABIO Mobile e deixe seu smartphone disponível para colaborar com a rede científica.'],
  en:['⚡ Activate your LABIO device','Open LABIO Mobile and make your smartphone available to support the scientific network.'],
  es:['⚡ Activa tu dispositivo LABIO','Abre LABIO Mobile y deja tu smartphone disponible para colaborar con la red científica.']
} as const;

Notifications.setNotificationHandler({
  handleNotification:async()=>({shouldPlaySound:false,shouldSetBadge:true,shouldShowBanner:true,shouldShowList:true})
});

async function configureDailyNotifications(enabled:boolean,language:string=i18n.language){
  const previous=JSON.parse(await AsyncStorage.getItem(DAILY_NOTIFICATION_IDS_KEY) || '[]');
  await Promise.all(previous.map((id:string)=>Notifications.cancelScheduledNotificationAsync(id).catch(()=>{})));
  await AsyncStorage.removeItem(DAILY_NOTIFICATION_IDS_KEY);
  if(!enabled) return;
  if(Platform.OS==='android'){
    await Notifications.setNotificationChannelAsync('labio-daily',{name:'LABIO — ativação diária do dispositivo',importance:Notifications.AndroidImportance.DEFAULT,vibrationPattern:[0,180,100,180],lightColor:'#1764FF'});
  }
  const permission=await Notifications.requestPermissionsAsync();
  if(permission.status!=='granted') return;
  const locale=(['pt-BR','en','es'].includes(language) ? language : 'pt-BR') as keyof typeof DAILY_NOTIFICATION_COPY;
  const [title,body]=DAILY_NOTIFICATION_COPY[locale];
  const id=await Notifications.scheduleNotificationAsync({
    content:{title,body,data:{screen:'node',section:'device-activation'},color:'#1764FF'},
    trigger:{type:Notifications.SchedulableTriggerInputTypes.DAILY,hour:19,minute:0,channelId:'labio-daily'}
  });
  const ids=[id];
  await AsyncStorage.setItem(DAILY_NOTIFICATION_IDS_KEY,JSON.stringify(ids));
}

async function ensureLabioBackgroundStarted():Promise<void>{
  if(Platform.OS!=='android') return;
  if(Platform.Version>=33){
    const requested=await AsyncStorage.getItem(NOTIFICATION_PERMISSION_KEY);
    if(requested!=='1'){
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      await AsyncStorage.setItem(NOTIFICATION_PERMISSION_KEY,'1');
    }
  }
  const [accessToken,storedNode]=await Promise.all([
    AsyncStorage.getItem('labio_access_token'),
    AsyncStorage.getItem('labio_node')
  ]);
  if(!accessToken || !storedNode) return;
  const node=JSON.parse(storedNode);
  if(!node?.id) return;
  await startLabioBackground({
    apiBase:LABIO_API,
    accessToken,
    nodeId:String(node.id),
    capabilities:MOBILE_CAPABILITIES
  });
}

const LEGAL_CONTENTS={
  'pt-BR':{
  terms:{
    title:'Termos de Uso',
    subtitle:`Versão ${LEGAL_VERSION}`,
    sections:[
      ['1. Serviço','O LABIO Mobile integra a LABIO.NETWORK para acompanhar e executar jobs científicos compatíveis. O serviço é fornecido para apoio à pesquisa e não substitui validação científica, clínica ou profissional.'],
      ['2. Conta e segurança','Você é responsável pelas informações da conta, pela proteção de suas credenciais e pelas atividades autorizadas em seus dispositivos.'],
      ['3. Jobs e resultados','Entradas científicas podem ser enviadas ao dispositivo selecionado, processadas localmente e devolvidas ao Workspace. Resultados devem ser revisados pelo pesquisador antes de qualquer uso.'],
      ['4. Recursos e créditos','Créditos representam unidades internas da plataforma e não constituem moeda, investimento ou promessa de pagamento. As regras de obtenção e consumo podem ser atualizadas com comunicação adequada.'],
      ['5. Uso aceitável','É proibido enviar conteúdo ilícito, código malicioso, dados sem autorização ou jobs destinados a comprometer dispositivos, contas, redes ou terceiros.'],
      ['6. Disponibilidade','O serviço pode sofrer interrupções, manutenção e mudanças técnicas. Jobs podem falhar por rede, energia, armazenamento, compatibilidade ou limites definidos pelo usuário.'],
      ['7. Encerramento','Você pode parar a contribuição a qualquer momento e solicitar a exclusão da conta. Violações destes termos podem resultar em suspensão ou encerramento.']
    ]
  },
  privacy:{
    title:'Política de Privacidade',
    subtitle:`Versão ${LEGAL_VERSION}`,
    sections:[
      ['Responsável','LABIO.NETWORK é o serviço identificado nesta política. Um canal público de contato de privacidade deverá constar na página publicada antes do lançamento.'],
      ['Dados da conta','Podemos tratar nome, e-mail, identificador da conta, credenciais protegidas, sessões e identificador fornecido pelo Google quando esse login for escolhido.'],
      ['Dados do dispositivo','Para operar a rede, tratamos modelo, plataforma, arquitetura, quantidade de CPU, memória, armazenamento disponível, bateria, preferências de rede e horários de atividade.'],
      ['Dados científicos','Entradas, parâmetros, progresso, logs e resultados dos jobs são transmitidos entre Workspace, backend e dispositivo executor conforme a tarefa.'],
      ['Finalidades','Os dados são usados para autenticação, segurança, agendamento, execução e histórico de jobs, cálculo de créditos, suporte e prevenção de abuso.'],
      ['Compartilhamento','Os dados necessários ao job podem ser processados pelo dispositivo autorizado selecionado na rede. Provedores de infraestrutura e autenticação podem tratar dados apenas para prestar seus serviços.'],
      ['Segurança e retenção','Aplicamos controles de acesso e limpeza de arquivos temporários após o envio do resultado. Registros de conta, segurança, créditos e jobs são mantidos enquanto necessários às finalidades informadas e obrigações aplicáveis.'],
      ['Seus direitos','Você pode consultar ou corrigir dados e solicitar a exclusão da conta. Dados cuja retenção seja necessária por segurança, fraude ou obrigação legal poderão ser conservados pelo prazo aplicável.']
    ]
  },
  distributed:{
    title:'Contribuição do dispositivo',
    subtitle:'Consentimento específico e revogável',
    sections:[
      ['O que acontece','Quando a contribuição estiver ativa, o aparelho consulta a fila e pode baixar entradas de jobs científicos compatíveis, processá-las localmente e enviar resultados e logs ao LABIO.NETWORK.'],
      ['Recursos utilizados','O processamento pode usar CPU, memória, armazenamento temporário, bateria e conexão de rede. Você escolhe os limites disponíveis e o sistema não deve ultrapassá-los.'],
      ['Seu controle','A contribuição é voluntária. Você pode pausar novos jobs, limitar CPU, rede e bateria ou desvincular o dispositivo. Um job já iniciado pode precisar concluir ou ser encerrado com segurança.'],
      ['Armazenamento','Arquivos de entrada, saída e trabalho são temporários e são apagados após o resultado ser aceito pelo servidor ou após a falha ser registrada. Componentes científicos instalados permanecem no app.'],
      ['Cuidados','O uso contínuo pode aumentar consumo de energia, dados e temperatura. As proteções configuradas pelo usuário devem permanecer ativadas. Não participe em redes ou aparelhos sem autorização.']
    ]
  }
  },
  en:{
    terms:{
      title:'Terms of Use', subtitle:`Version ${LEGAL_VERSION}`,
      sections:[
        ['1. Service','LABIO Mobile connects to LABIO.NETWORK to monitor and run compatible scientific jobs. It supports research and does not replace scientific, clinical, or professional validation.'],
        ['2. Account and security','You are responsible for your account information, credentials, and activities authorized on your devices.'],
        ['3. Jobs and results','Scientific inputs may be sent to a selected device, processed locally, and returned to the Workspace. Researchers must review every result before use.'],
        ['4. Resources and credits','Credits are internal platform units. They are not currency, an investment, or a promise of payment. Earning and spending rules may change with appropriate notice.'],
        ['5. Acceptable use','Illegal content, malicious code, unauthorized data, and jobs intended to compromise devices, accounts, networks, or third parties are prohibited.'],
        ['6. Availability','Maintenance and technical interruptions may occur. Jobs may fail because of connectivity, power, storage, compatibility, or user-defined limits.'],
        ['7. Termination','You may stop contributing at any time and request account deletion. Violations may result in suspension or termination.']
      ]
    },
    privacy:{
      title:'Privacy Policy', subtitle:`Version ${LEGAL_VERSION}`,
      sections:[
        ['Controller','LABIO.NETWORK is the service described in this policy. The published version will provide the official privacy contact.'],
        ['Account data','We may process name, email, account ID, protected credentials, sessions, and the identifier supplied by Google when that sign-in method is selected.'],
        ['Device data','To operate the network, we process device model, platform, architecture, CPU, memory, available storage, battery, network preferences, and activity times.'],
        ['Scientific data','Job inputs, parameters, progress, logs, and results move between the Workspace, backend, and authorized executor device as required by the task.'],
        ['Purposes','Data is used for authentication, security, scheduling, execution, job history, credit calculation, support, and abuse prevention.'],
        ['Sharing','Data required by a job may be processed by the authorized device selected by the network. Infrastructure and authentication providers process data only to deliver their services.'],
        ['Security and retention','Access controls are applied and temporary job files are deleted after the result is accepted or the test fails. Account, security, credit, and job records are retained only as necessary.'],
        ['Your rights','You may access or correct data and request account deletion. Records required for security, fraud prevention, or legal obligations may be retained for the applicable period.']
      ]
    },
    distributed:{
      title:'Device contribution', subtitle:'Specific and revocable consent',
      sections:[
        ['What happens','While contribution is enabled, the device checks the queue, downloads compatible scientific job inputs, processes them locally, and sends results and logs to LABIO.NETWORK.'],
        ['Resources used','Processing may use CPU, memory, temporary storage, battery, and network connectivity. You choose the available limits.'],
        ['Your control','Contribution is voluntary. You can pause new jobs, limit CPU, network and battery use, or unlink the device. A job already running may need to finish or stop safely.'],
        ['Temporary files','Input, output, and working files are deleted after the server accepts the result or records a failure. Installed scientific components remain in the app.'],
        ['Care','Continuous use may increase energy, data, and temperature. Keep your protections enabled and do not contribute from unauthorized devices or networks.']
      ]
    }
  },
  es:{
    terms:{
      title:'Términos de Uso', subtitle:`Versión ${LEGAL_VERSION}`,
      sections:[
        ['1. Servicio','LABIO Mobile se conecta a LABIO.NETWORK para supervisar y ejecutar jobs científicos compatibles. Apoya la investigación y no sustituye la validación científica, clínica o profesional.'],
        ['2. Cuenta y seguridad','Eres responsable de la información de tu cuenta, tus credenciales y las actividades autorizadas en tus dispositivos.'],
        ['3. Jobs y resultados','Las entradas científicas pueden enviarse a un dispositivo seleccionado, procesarse localmente y regresar al Workspace. El investigador debe revisar los resultados antes de usarlos.'],
        ['4. Recursos y créditos','Los créditos son unidades internas de la plataforma. No son moneda, inversión ni promesa de pago. Las reglas pueden cambiar con la comunicación correspondiente.'],
        ['5. Uso aceptable','Se prohíben contenidos ilícitos, código malicioso, datos no autorizados y jobs destinados a comprometer dispositivos, cuentas, redes o terceros.'],
        ['6. Disponibilidad','Puede haber mantenimiento e interrupciones técnicas. Los jobs pueden fallar por conexión, energía, almacenamiento, compatibilidad o límites del usuario.'],
        ['7. Finalización','Puedes detener tu contribución en cualquier momento y solicitar la eliminación de la cuenta. Las infracciones pueden causar suspensión o cancelación.']
      ]
    },
    privacy:{
      title:'Política de Privacidad', subtitle:`Versión ${LEGAL_VERSION}`,
      sections:[
        ['Responsable','LABIO.NETWORK es el servicio descrito en esta política. La versión publicada indicará el canal oficial de privacidad.'],
        ['Datos de la cuenta','Podemos tratar nombre, correo, identificador de cuenta, credenciales protegidas, sesiones y el identificador proporcionado por Google.'],
        ['Datos del dispositivo','Para operar la red tratamos modelo, plataforma, arquitectura, CPU, memoria, almacenamiento disponible, batería, preferencias de red y horarios de actividad.'],
        ['Datos científicos','Entradas, parámetros, progreso, registros y resultados circulan entre Workspace, backend y el dispositivo ejecutor autorizado según la tarea.'],
        ['Finalidades','Los datos se utilizan para autenticación, seguridad, planificación, ejecución, historial, cálculo de créditos, soporte y prevención de abusos.'],
        ['Compartición','Los datos necesarios pueden ser procesados por el dispositivo autorizado seleccionado. Los proveedores de infraestructura y autenticación los tratan para prestar sus servicios.'],
        ['Seguridad y conservación','Aplicamos controles de acceso. Los archivos temporales se eliminan cuando el servidor acepta el resultado o registra el fallo. Los demás registros se conservan solo cuando es necesario.'],
        ['Tus derechos','Puedes consultar o corregir datos y solicitar la eliminación de tu cuenta. Los registros necesarios por seguridad, fraude u obligación legal pueden conservarse durante el plazo aplicable.']
      ]
    },
    distributed:{
      title:'Contribución del dispositivo', subtitle:'Consentimiento específico y revocable',
      sections:[
        ['Qué sucede','Mientras la contribución está activa, el dispositivo consulta la cola, descarga entradas compatibles, procesa localmente y envía resultados y registros a LABIO.NETWORK.'],
        ['Recursos utilizados','El procesamiento puede usar CPU, memoria, almacenamiento temporal, batería y red. Tú eliges los límites disponibles.'],
        ['Tu control','La contribución es voluntaria. Puedes pausar nuevos jobs, limitar CPU, red y batería o desvincular el dispositivo. Un job activo puede necesitar terminar o detenerse de forma segura.'],
        ['Archivos temporales','Los archivos de entrada, salida y trabajo se eliminan cuando el servidor acepta el resultado o registra el fallo. Los componentes científicos instalados permanecen en la app.'],
        ['Cuidados','El uso continuo puede aumentar el consumo de energía, datos y temperatura. Mantén activadas las protecciones y no contribuyas desde dispositivos o redes sin autorización.']
      ]
    }
  }
} as const;

type LegalKind='terms'|'privacy'|'distributed';
function getLegalContent(){
  const language=(['pt-BR','en','es'].includes(i18n.language) ? i18n.language : 'pt-BR') as keyof typeof LEGAL_CONTENTS;
  return LEGAL_CONTENTS[language];
}


function Logo({size=46}:{size?:number}) {
  const stroke = Math.max(1.65, size * 0.041);
  return (
    <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Polygon
          points="50,6 87,27 87,71 50,93 13,71 13,27"
          fill="none"
          stroke={C.teal}
          strokeWidth={stroke * 1.25}
          strokeLinejoin="round"
        />
        <Line x1="50" y1="35" x2="31" y2="66" stroke={C.teal} strokeWidth={stroke} strokeLinecap="round"/>
        <Line x1="50" y1="35" x2="69" y2="66" stroke={C.teal} strokeWidth={stroke} strokeLinecap="round"/>
        <Line x1="31" y1="66" x2="69" y2="66" stroke={C.teal} strokeWidth={stroke} strokeLinecap="round"/>
        <Circle cx="50" cy="31" r="7.2" fill={C.white} stroke={C.teal} strokeWidth={stroke}/>
        <Circle cx="27" cy="69" r="7.2" fill={C.white} stroke={C.teal} strokeWidth={stroke}/>
        <Circle cx="73" cy="69" r="7.2" fill={C.white} stroke={C.teal} strokeWidth={stroke}/>
      </Svg>
    </View>
  );
}

function LegalScreen({kind,onBack}:{kind:LegalKind,onBack:()=>void}){
  useTranslation();
  const {dark}=useTheme();
  const T=themeColors(dark);
  const content=getLegalContent()[kind];
  return <ScreenShell>
    <ScrollView contentContainerStyle={s.page}>
      <Header back onBack={onBack} menu={false}/>
      <Txt style={s.pageTitle}>{content.title}</Txt>
      <Txt tone="muted" style={s.pageSub}>{content.subtitle}</Txt>
      <View style={{gap:12}}>
        {content.sections.map(([title,body],index)=><Card key={title}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10,marginBottom:8}}>
            <View style={[s.legalNumber,{backgroundColor:index%3===0?C.blue:index%3===1?C.purple:C.teal}]}>
              <Text style={{color:'#fff',fontWeight:'900'}}>{index+1}</Text>
            </View>
            <Txt style={s.section}>{title}</Txt>
          </View>
          <Text style={{color:T.muted,fontSize:14,lineHeight:22}}>{body}</Text>
        </Card>)}
      </View>
      <Text style={{color:T.muted,fontSize:12,lineHeight:18,marginTop:16,textAlign:'center'}}>
        Texto preparatório para a V1. A versão publicada deverá informar o responsável jurídico e o canal oficial de privacidade.
      </Text>
    </ScrollView>
  </ScreenShell>;
}

function LegalHub({onBack}:{onBack:()=>void}){
  useTranslation();
  const {dark}=useTheme();
  const T=themeColors(dark);
  const legal=getLegalContent();
  const groups=[
    ['document-text-outline',C.blue,legal.terms.title,legal.terms],
    ['lock-closed-outline',C.purple,legal.privacy.title,legal.privacy],
    ['hardware-chip-outline',C.teal,legal.distributed.title,legal.distributed]
  ] as const;
  return <ScreenShell><ScrollView contentContainerStyle={s.page}>
    <Header back onBack={onBack} menu={false}/>
    <Txt style={s.pageTitle}>Termos e Privacidade</Txt>
    <Txt tone="muted" style={s.pageSub}>Conta, dados e contribuição • {LEGAL_VERSION}</Txt>
    {groups.map(([icon,color,label,content])=><Card key={label} style={{marginBottom:12}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12,marginBottom:8}}>
        <View style={[s.helpStepIcon,{backgroundColor:`${color}18`}]}>
          <Ionicons name={icon} size={24} color={color}/>
        </View>
        <Txt style={{fontSize:18,fontWeight:'900'}}>{label}</Txt>
      </View>
      {content.sections.map(([title,body])=><View key={title} style={{marginTop:10}}>
        <Txt style={{fontSize:14,fontWeight:'800'}}>{title}</Txt>
        <Text style={{color:T.muted,fontSize:13,lineHeight:20,marginTop:3}}>{body}</Text>
      </View>)}
    </Card>)}
  </ScrollView></ScreenShell>;
}


function Header({
  back,
  onBack,
  menu=true,
  onMenu,
  onNotifications
}:{
  back?:boolean,
  onBack?:()=>void,
  menu?:boolean,
  onMenu?:()=>void,
  onNotifications?:()=>void
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const [hasUnreadNotifications,setHasUnreadNotifications]=useState(false);

  useEffect(()=>{
    if(!onNotifications) return;
    let mounted=true;
    async function checkNotifications(){
      try{
        const token=await AsyncStorage.getItem('labio_access_token');
        if(!token) return;
        const [response,lastSeen]=await Promise.all([
          labioApiFetch(`${LABIO_API}/me/jobs`,{
            headers:{'Authorization':`Bearer ${token}`}
          }),
          AsyncStorage.getItem('labio_notifications_seen_at')
        ]);
        if(!response.ok) return;
        const jobs=await response.json();
        const seenAt=lastSeen ? new Date(lastSeen).getTime() : 0;
        const unread=(Array.isArray(jobs) ? jobs : []).some((job:any)=>{
          const eventAt=job.completed_at || job.started_at || job.created_at;
          return eventAt && new Date(eventAt).getTime() > seenAt;
        });
        if(mounted) setHasUnreadNotifications(unread);
      }catch{}
    }
    checkNotifications();
    const timer=setInterval(checkNotifications,15000);
    return ()=>{
      mounted=false;
      clearInterval(timer);
    };
  },[onNotifications]);

  return (
    <View style={[s.header,{backgroundColor:T.bg}]}>
      <Pressable onPress={back?onBack:onMenu} style={s.side} hitSlop={10}>
        {back
          ? <Ionicons name="chevron-back" size={29} color={T.text}/>
          : menu ? <Ionicons name="menu" size={29} color={T.text}/> : null}
      </Pressable>

      <View style={s.brandRow}>
        <Logo size={32}/>
        <Text style={[s.brandLabio,{color:T.text}]}>LABIO</Text>
        <Text style={s.brandMobile}> Mobile</Text>
      </View>

      <Pressable onPress={onNotifications} style={[s.side,{alignItems:'flex-end'}]} hitSlop={10}>
        <Ionicons name="notifications-outline" size={27} color={T.text}/>
        {hasUnreadNotifications && <View style={s.notifyDot}/>}
      </Pressable>
    </View>
  );
}

function Card({children,style}:{children:React.ReactNode,style?:any}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  return <View style={[s.card,{backgroundColor:T.surface,borderColor:T.border},style]}>{children}</View>;
}

function Field({
  icon,
  placeholder,
  secure,
  value,
  onChangeText,
  keyboardType='default',
  autoCapitalize='none',
  compact=false
}:{
  icon:any;
  placeholder:string;
  secure?:boolean;
  value?:string;
  onChangeText?:(text:string)=>void;
  keyboardType?:any;
  autoCapitalize?:any;
  compact?:boolean;
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const [passwordVisible,setPasswordVisible]=useState(false);

  return (
    <View style={[s.field,compact && {height:46,borderRadius:12,paddingHorizontal:14,gap:11},{backgroundColor:T.input,borderColor:T.border}]}>
      <Ionicons name={icon} size={compact ? 20 : 23} color={T.text}/>

      <TextInput
        style={[s.input,compact && {fontSize:15},{color:T.text}]}
        placeholder={placeholder}
        placeholderTextColor={T.muted}
        secureTextEntry={Boolean(secure && !passwordVisible)}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />

      {secure && (
        <Pressable
          onPress={()=>setPasswordVisible(visible=>!visible)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={passwordVisible ? 'Ocultar senha' : 'Mostrar senha'}
        >
          <Ionicons
            name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
            size={compact ? 20 : 23}
            color={T.text}
          />
        </Pressable>
      )}
    </View>
  );
}

function Primary({title,onPress,disabled=false}:{title:string,onPress?:()=>void;disabled?:boolean}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={()=>{
        console.log('[LABIO PRIMARY PRESS]',title);
        onPress?.();
      }}
      style={[s.primary,disabled&&{opacity:.55}]}
    >
      <Text style={s.primaryText}>{title}</Text>
    </Pressable>
  );
}

function BottomNav({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const {t}=useTranslation();
  const T=themeColors(dark);
  const items:any[] = [
    ['home',t('navigation.home'),'home-outline',C.teal],
    ['jobs',t('navigation.jobs'),'briefcase-outline',C.blue],
    ['node',t('navigation.node'),'share-variant-outline',C.purple],
    ['credits',t('navigation.credits'),'database-outline',C.amber],
    ['settings',t('navigation.settings'),'cog-outline',C.pink]
  ];
  return (
    <View style={[s.bottomNav,{backgroundColor:T.surface,borderTopColor:T.border}]}>
      {items.map(([key,label,icon,color])=>{
        const active=screen===key || (key==='jobs' && ['jobs-help','job','complete','history'].includes(screen));
        return <Pressable key={key} onPress={()=>setScreen(key)} style={s.navItem}>
          <View style={[s.navIconWrap,active&&{backgroundColor:`${color}18`}]}>
            <MaterialCommunityIcons name={icon} size={23} color={active?color:T.text}/>
          </View>
          <Text
            style={[
              s.navText,
              {color:dark ? '#FFFFFF' : active ? color : T.muted},
              active&&{fontWeight:'800'},
            ]}
          >
            {label}
          </Text>
        </Pressable>
      })}
    </View>
  );
}




function Txt({style,children,tone='text',...props}:any) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const color = tone==='muted' ? T.muted : tone==='teal' ? C.teal : T.text;
  return <Text {...props} style={[style,{color}]}>{children}</Text>;
}

function ScreenShell({children}:{children:React.ReactNode}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  return (
    <SafeAreaView
      style={[s.safe,{backgroundColor:T.bg}]}
      onTouchStart={()=>{
        console.log('[LABIO TOUCH ROOT]');
      }}
    >
      {children}
    </SafeAreaView>
  );
}

function StartupNetworkAnimation() {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const flow=useRef(new Animated.Value(0)).current;
  const pulse=useRef(new Animated.Value(0)).current;

  useEffect(()=>{
    const flowAnimation=Animated.loop(
      Animated.timing(flow,{
        toValue:1,
        duration:1800,
        useNativeDriver:true,
      })
    );
    const pulseAnimation=Animated.loop(
      Animated.sequence([
        Animated.timing(pulse,{toValue:1,duration:900,useNativeDriver:true}),
        Animated.timing(pulse,{toValue:0,duration:900,useNativeDriver:true}),
      ])
    );
    flowAnimation.start();
    pulseAnimation.start();
    return ()=>{
      flowAnimation.stop();
      pulseAnimation.stop();
    };
  },[flow,pulse]);

  const connectionDot=(
    key:string,
    left:number,
    top:number,
    x:number,
    y:number,
    delay:number
  )=><Animated.View
    key={key}
    style={[
      s.startupFlowDot,
      {
        left,
        top,
        opacity:flow.interpolate({
          inputRange:[0,delay,Math.min(delay+.16,1),Math.min(delay+.48,1),1],
          outputRange:[0,0,1,0,0],
        }),
        transform:[
          {translateX:flow.interpolate({inputRange:[0,1],outputRange:[0,x]})},
          {translateY:flow.interpolate({inputRange:[0,1],outputRange:[0,y]})},
        ],
      },
    ]}
  />;

  const node=(
    icon:string,
    label:string,
    left:number,
    top:number,
    color:string
  )=><View style={[s.startupNode,{left,top,backgroundColor:T.surface,borderColor:T.border}]}>
    <View style={[s.startupNodeIcon,{backgroundColor:`${color}18`}]}>
      <MaterialCommunityIcons name={icon as any} size={24} color={color}/>
    </View>
    <Text style={[s.startupNodeLabel,{color:T.text}]}>{label}</Text>
  </View>;

  return <View style={s.startupWrap}>
    <View style={s.startupScene}>
      <Svg width="300" height="260" style={StyleSheet.absoluteFill}>
        <Line x1="58" y1="174" x2="150" y2="92" stroke={dark?'#35506F':'#C7D8EA'} strokeWidth="2" strokeDasharray="5 6"/>
        <Line x1="242" y1="174" x2="150" y2="92" stroke={dark?'#35506F':'#C7D8EA'} strokeWidth="2" strokeDasharray="5 6"/>
        <Line x1="150" y1="222" x2="150" y2="92" stroke={dark?'#35506F':'#C7D8EA'} strokeWidth="2" strokeDasharray="5 6"/>
      </Svg>

      <Animated.View
        style={[
          s.startupPulse,
          {
            borderColor:dark?'#2563EB':'#7FB0FF',
            opacity:pulse.interpolate({inputRange:[0,1],outputRange:[.42,0]}),
            transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[.82,1.45]})}],
          },
        ]}
      />
      <View style={[s.startupCore,{backgroundColor:T.surface,borderColor:T.border}]}>
        <Logo size={54}/>
      </View>

      {node('cellphone','Smartphone',20,145,C.teal)}
      {node('monitor','Desktop',216,145,C.blue)}
      {node('server','Servidor',108,198,C.purple)}

      {connectionDot('phone',58,172,92,-80,.02)}
      {connectionDot('desktop',240,172,-90,-80,.18)}
      {connectionDot('server',148,218,2,-126,.34)}
    </View>

    <Txt style={s.startupTitle}>Conectando à rede científica</Txt>
    <Txt tone="muted" style={s.startupSubtitle}>Preparando seu espaço LABIO...</Txt>
    <View style={[s.startupProgressTrack,{backgroundColor:dark?'#1D2C42':'#DDE8F4'}]}>
      <Animated.View
        style={[
          s.startupProgress,
          {
            transform:[{
              translateX:flow.interpolate({inputRange:[0,1],outputRange:[-132,132]})
            }],
          },
        ]}
      />
    </View>
  </View>;
}

function Welcome({setScreen}:{setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme(); const T=themeColors(dark);
  return <ScreenShell>
    <View style={[s.welcome,{backgroundColor:T.bg}]}>
      <Logo size={82}/>
      <Txt style={s.welcomeBrand}>LABIO <Text style={{color:C.teal}}>Mobile</Text></Txt>
      <Txt tone="muted" style={s.welcomeTag}>Contribua. Pesquise. Avance.</Txt>

      <View style={{width:'100%',marginTop:54}}>
        <Primary title="ENTRAR" onPress={()=>setScreen('login')}/>
        <View style={{height:12}}/>
        <Pressable style={[s.outline,{borderColor:C.teal}]} onPress={()=>setScreen('register')}>
          <Text style={s.outlineText}>CRIAR CONTA</Text>
        </Pressable>
      </View>
    </View>
  </ScreenShell>
}

function DeviceConsent({onAccept}:{onAccept:()=>Promise<void>}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const [accepted,setAccepted]=useState(false);
  const [saving,setSaving]=useState(false);
  return <ScreenShell>
    <ScrollView contentContainerStyle={[s.page,{paddingTop:28,paddingBottom:32}]}>
      <View style={{alignItems:'center',marginBottom:22}}>
        <Logo size={68}/>
        <Txt style={[s.pageTitle,{marginTop:12,textAlign:'center'}]}>Antes de começar</Txt>
        <Txt tone="muted" style={[s.pageSub,{textAlign:'center'}]}>
          Este aceite será solicitado uma única vez neste dispositivo para a versão atual.
        </Txt>
      </View>
      <Card>
        {[
          ['document-text-outline','Termos de Uso','Regras da conta e utilização científica da plataforma.'],
          ['lock-closed-outline','Política de Privacidade','Dados de conta, dispositivo, jobs e segurança.'],
          ['hardware-chip-outline','Processamento distribuído','Contribuição voluntária, pausável e limitada aos recursos escolhidos.']
        ].map(([icon,title,copy])=><View key={title} style={[s.notificationRow,{borderTopColor:T.border}]}>
          <Ionicons name={icon as any} size={22} color={C.teal}/>
          <View style={{flex:1}}><Txt style={s.detailLabel}>{title}</Txt><Txt tone="muted" style={s.detailSub}>{copy}</Txt></View>
        </View>)}
      </Card>
      <Pressable style={[s.terms,{marginVertical:18}]} onPress={()=>setAccepted(!accepted)}>
        <View style={[s.checkBox,accepted&&{backgroundColor:C.teal,borderColor:C.teal}]}>
          {accepted&&<Ionicons name="checkmark" size={18} color="#fff"/>}
        </View>
        <Text style={[s.termsText,{color:T.text,flex:1,fontSize:13,lineHeight:19}]}>
          Li e aceito os Termos, a Política de Privacidade e autorizo a contribuição voluntária configurável.
        </Text>
      </Pressable>
      <Primary
        title={saving?'SALVANDO...':'ACEITAR E CONTINUAR'}
        onPress={async()=>{
          if(!accepted||saving) return;
          setSaving(true);
          try{await onAccept();}finally{setSaving(false);}
        }}
      />
      {!accepted&&<Txt tone="muted" style={{textAlign:'center',fontSize:12,marginTop:10}}>Marque o aceite para continuar.</Txt>}
    </ScrollView>
  </ScreenShell>;
}

function RegistrationWelcome({user,setScreen}:{user:any;setScreen:(x:Screen)=>void}) {
  const firstName=String(user?.name||'').trim().split(' ')[0]||'Pesquisador';
  const {dark}=useTheme();
  const T=themeColors(dark);
  return <ScreenShell><View style={[s.welcome,{paddingHorizontal:28,backgroundColor:T.bg}]}>
    <View style={{width:96,height:96,borderRadius:48,backgroundColor:'#EAF8F5',alignItems:'center',justifyContent:'center'}}>
      <Ionicons name="checkmark-circle" size={72} color={C.teal}/>
    </View>
    <Txt style={[s.welcomeBrand,{marginTop:22,textAlign:'center'}]}>Bem-vindo, {firstName}!</Txt>
    <Txt tone="muted" style={[s.welcomeTag,{textAlign:'center',lineHeight:22}]}>Sua conta LABIO foi criada e já funciona no Mobile e no Workspace com o mesmo e-mail.</Txt>
    <View style={[s.registrationIdentity,{backgroundColor:T.surface,borderColor:T.border}]}>
      <View style={[s.registrationIdentityIcon,{backgroundColor:T.soft}]}>
        <Ionicons name="person-outline" size={25} color={C.teal}/>
      </View>
      <View style={{flex:1}}>
        <Txt style={{fontSize:15,fontWeight:'900'}}>{user?.name || 'Novo pesquisador'}</Txt>
        <Txt tone="muted" style={{fontSize:12,marginTop:3}}>{user?.email || 'E-mail da conta'}</Txt>
        <Txt tone="muted" style={{fontSize:11,marginTop:5}}>Esses dados já estão sincronizados com seu perfil.</Txt>
      </View>
    </View>
    <View style={{width:'100%',marginTop:24}}>
      <Primary title="COMPLETAR MEU PERFIL" onPress={()=>setScreen('profile')}/>
      <Pressable style={[s.outline,{borderColor:T.border,marginTop:10}]} onPress={()=>setScreen('home')}>
        <Txt style={{fontSize:14,fontWeight:'900'}}>IR PARA O INÍCIO</Txt>
      </Pressable>
    </View>
  </View></ScreenShell>;
}

function Forgot({setScreen}:{setScreen:(x:Screen)=>void}) {
  const [email,setEmail]=useState('');
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');

  async function sendReset(){
    const normalized=email.trim().toLowerCase();
    if(!normalized.includes('@')){setError('Informe um e-mail válido.');return;}
    try{
      setLoading(true);setError('');setMessage('');
      const response=await labioApiFetch(`${LABIO_API}/auth/password-reset/request`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:normalized})
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data?.detail||'Não foi possível enviar as instruções.');
      setMessage(data?.message||'Se encontrarmos uma conta com este e-mail, você receberá em instantes uma mensagem de no-reply@labio.network com o link para criar uma nova senha.');
    }catch(err:any){setError(err?.message||'Erro ao solicitar nova senha.');}
    finally{setLoading(false);}
  }
  return <ScreenShell>
    <ScrollView contentContainerStyle={s.page}>
      <Header back onBack={()=>setScreen('login')} menu={false}/>
      <Txt style={s.pageTitle}>Recuperar senha</Txt>
      <Txt tone="muted" style={s.pageSub}>Informe seu e-mail para receber as instruções de redefinição.</Txt>

      <Card>
        <Field icon="mail-outline" placeholder="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"/>
      </Card>

      {!!message&&<Txt style={{color:C.green,fontWeight:'700',marginTop:12}}>{message}</Txt>}
      {!!error&&<Txt style={{color:C.red,fontWeight:'700',marginTop:12}}>{error}</Txt>}

      <View style={{marginTop:12}}>
        <Primary title={loading?'ENVIANDO...':'ENVIAR INSTRUÇÕES'} onPress={sendReset}/>
      </View>
    </ScrollView>
  </ScreenShell>
}

function MenuScreen({setScreen}:{setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const {t}=useTranslation();
  const T=themeColors(dark);

  const items:any[] = [
    ['home-outline',t('navigation.home'),'home'],
    ['briefcase-outline',t('navigation.jobs'),'jobs'],
    ['share-variant-outline',t('navigation.myNode'),'node'],
    ['database-outline',t('navigation.credits'),'credits'],
    ['history',t('navigation.history'),'history'],
    ['cog-outline',t('navigation.settings'),'settings'],
  ];

  return <ScreenShell>
    <ScrollView contentContainerStyle={s.page}>
      <Header back onBack={()=>setScreen('home')} menu={false}/>
      <Txt style={s.pageTitle}>{t('navigation.menu')}</Txt>
      <Txt tone="muted" style={s.pageSub}>{t('navigation.menuSubtitle')}</Txt>
      <Card>
        {items.map(x=><Pressable key={x[1]} onPress={()=>setScreen(x[2])} style={[s.detailRow,{borderTopColor:T.border}]}>
          <MaterialCommunityIcons name={x[0]} size={22} color={C.teal}/>
          <Txt style={[s.detailLabel,{flex:1}]}>{x[1]}</Txt>
          <Ionicons name="chevron-forward" size={18} color={C.teal}/>
        </Pressable>)}
      </Card>
    </ScrollView>
  </ScreenShell>
}

function NotificationsScreen({setScreen}:{setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const [alerts,setAlerts]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    let mounted=true;
    async function loadNotifications(){
      try{
        const token=await AsyncStorage.getItem('labio_access_token');
        if(!token) throw new Error('Sessão não encontrada.');
        const response=await labioApiFetch(`${LABIO_API}/me/jobs`,{
          headers:{'Authorization':`Bearer ${token}`}
        });
        const jobs=await response.json();
        if(!response.ok) throw new Error(jobs?.detail || 'Não foi possível carregar as notificações.');
        const events=(Array.isArray(jobs) ? jobs : [])
          .filter((job:any)=>['completed','failed','running','assigned'].includes(job.status))
          .map((job:any)=>({
            id:`${job.id}-${job.status}`,
            job,
            eventAt:job.completed_at || job.started_at || job.created_at,
            title:job.status==='completed'
              ? 'Job concluído'
              : job.status==='failed'
                ? 'Job falhou'
                : 'Job em execução',
            description:job.status==='completed'
              ? `${jobPresentation(job.tool).title} finalizado. +${formatLabioCredits(job.credits_reward || 0)} créditos.`
              : job.status==='failed'
                ? `${jobPresentation(job.tool).title} não foi concluído. Confira os detalhes no histórico.`
                : `${jobPresentation(job.tool).title} está em ${Math.round(job.progress || 0)}%.`
          }))
          .sort((a:any,b:any)=>new Date(b.eventAt).getTime()-new Date(a.eventAt).getTime())
          .slice(0,30);
        if(mounted){
          setAlerts(events);
          setError('');
        }
        await AsyncStorage.setItem('labio_notifications_seen_at',new Date().toISOString());
      }catch(err:any){
        if(mounted) setError(err?.message || 'Não foi possível carregar as notificações.');
      }finally{
        if(mounted) setLoading(false);
      }
    }
    loadNotifications();
    return ()=>{mounted=false;};
  },[]);

  return <ScreenShell>
    <ScrollView contentContainerStyle={s.page}>
      <Header back onBack={()=>setScreen('home')} menu={false}/>
      <Txt style={s.pageTitle}>Notificações</Txt>
      <Txt tone="muted" style={s.pageSub}>Alertas e eventos recentes da sua conta.</Txt>
      <Card>
        {loading && <Txt tone="muted">Carregando notificações...</Txt>}
        {!!error && <Txt style={{color:C.red,fontWeight:'700'}}>{error}</Txt>}
        {!loading && !error && alerts.length===0 && (
          <Txt tone="muted">Nenhuma notificação recente.</Txt>
        )}
        {alerts.map((alert:any)=><Pressable
          key={alert.id}
          onPress={()=>setScreen('history')}
          style={[s.notificationRow,{borderTopColor:T.border}]}
        >
          <View style={[s.notificationIcon,{backgroundColor:T.soft}]}>
            <SoftwareJobIcon tool={alert.job.tool} status={alert.job.status} size={30}/>
          </View>
          <View style={{flex:1}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}>
              <Txt style={s.detailLabel}>{alert.title}</Txt>
              <Txt tone="muted" style={{fontSize:11}}>{formatJobDate(alert.eventAt)}</Txt>
            </View>
            <Txt tone="muted" style={s.detailSub}>{alert.description}</Txt>
          </View>
          <Ionicons name="chevron-forward" size={18} color={softwareIconColor(alert.job.tool,alert.job.status==='failed')}/>
        </Pressable>)}
      </Card>
    </ScrollView>
  </ScreenShell>
}


function Login({setScreen,onAuthenticated,deviceLegalAccepted}:{
  setScreen:(x:Screen)=>void;
  onAuthenticated:(data:any,isNew:boolean)=>void;
  deviceLegalAccepted:boolean;
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [googleLegalOk,setGoogleLegalOk]=useState(deviceLegalAccepted);
  const googleConfigured=!GOOGLE_WEB_CLIENT_ID.includes('not-configured');

  async function handleGoogleLogin(){
    if(loading) return;
    if(!googleLegalOk){
      setError('Para criar ou vincular a conta Google, aceite os Termos, a Privacidade e a contribuição voluntária.');
      return;
    }
    if(!googleConfigured){
      setError('Login Google aguarda o Client ID do Google Cloud.');
      return;
    }

    try{
      setLoading(true);
      setError('');
      await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog:true});
      const googleResult=await GoogleSignin.signIn();
      if(!isSuccessResponse(googleResult)) return;

      const token=googleResult.data.idToken;
      if(!token) throw new Error('O Google não retornou uma identidade válida.');

      const response=await labioApiFetch(`${LABIO_API}/auth/google`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          id_token:token,
          device_name:Device.modelName || Device.deviceName || 'LABIO Mobile',
          platform:Platform.OS,
          legal_version:LEGAL_VERSION,
          terms_accepted:true,
          privacy_accepted:true,
          distributed_processing_accepted:true
        })
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data?.detail || 'Não foi possível entrar com Google.');
      await AsyncStorage.multiSet([
        ['labio_access_token',data.access_token],
        ['labio_user',JSON.stringify(data.user)]
      ]);
      rememberLabioAccessToken(data.access_token);
      onAuthenticated(data,Boolean(data.is_new_user));
    }catch(err:any){
      const developerError=
        String(err?.code || '') === '10' ||
        String(err?.message || '').includes('DEVELOPER_ERROR');
      setError(
        developerError
          ? 'O login Google desta versão ainda não foi autorizado. Atualize o LABIO Mobile pela Play Store e tente novamente.'
          : err?.message || 'Erro ao entrar com Google.'
      );
    }finally{
      setLoading(false);
    }
  }

  async function handleLogin(){
    if(loading) return;

    const normalizedEmail=email.trim().toLowerCase();

    if(!normalizedEmail || !password){
      setError('Informe seu e-mail e senha.');
      return;
    }

    try{
      setLoading(true);
      setError('');

      const response=await labioApiFetch(`${LABIO_API}/auth/login`,{
        method:'POST',
        headers:{
          'Content-Type':'application/json'
        },
        body:JSON.stringify({
          email:normalizedEmail,
          password,
          device_name:
            Device.modelName ||
            Device.deviceName ||
            'LABIO Mobile',
          platform:Platform.OS
        })
      });

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          'Não foi possível entrar.'
        );
      }

      await AsyncStorage.setItem(
        'labio_access_token',
        data.access_token
      );
      rememberLabioAccessToken(data.access_token);

      await AsyncStorage.setItem(
        'labio_user',
        JSON.stringify(data.user)
      );

      console.log(
        '[LABIO AUTH] login:',
        data.user.email
      );

      onAuthenticated(data,false);

    }catch(err:any){
      setError(
        err?.message ||
        'Erro ao conectar ao LABIO.NETWORK.'
      );

    }finally{
      setLoading(false);
    }
  }

  return (
    <ScreenShell>
      <ScrollView
        contentContainerStyle={[
          s.loginContent,
          {backgroundColor:T.bg}
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={()=>setScreen('welcome')}
          style={s.loginBack}
          hitSlop={10}
        >
          <Ionicons
            name="chevron-back"
            size={28}
            color={T.text}
          />
        </Pressable>

        <View style={s.loginBrand}>
          <Logo size={64}/>

          <Txt style={[s.loginLogoText,{color:T.text}]}>
            LABIO <Text style={{color:C.teal}}>Mobile</Text>
          </Txt>

          <Text style={[s.loginTagline,{color:T.muted}]}>
            Contribua. Pesquise. Avance.
          </Text>
        </View>

        <Txt style={s.loginTitle}>
          Entrar
        </Txt>

        <Field
          icon="mail-outline"
          placeholder="E-mail"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <View style={{height:10}}/>

        <Field
          icon="lock-closed-outline"
          placeholder="Senha"
          secure
          value={password}
          onChangeText={setPassword}
        />

        {!!error && (
          <Text
            style={{
              color:C.red,
              marginTop:12,
              fontSize:13,
              fontWeight:'600'
            }}
          >
            {error}
          </Text>
        )}

        <Pressable onPress={()=>setScreen('forgot')}>
          <Text style={s.forgotCompact}>
            Esqueci minha senha
          </Text>
        </Pressable>

        <Primary
          title={loading ? 'ENTRANDO...' : 'ENTRAR'}
          onPress={handleLogin}
        />

        <View style={s.orCompact}>
          <View style={s.orLine}/>
          <Txt style={s.orText}>ou</Txt>
          <View style={s.orLine}/>
        </View>

        {!deviceLegalAccepted&&<Pressable style={[s.terms,{marginVertical:0,marginBottom:12}]} onPress={()=>setGoogleLegalOk(!googleLegalOk)}>
          <View style={[s.checkBox,googleLegalOk&&{backgroundColor:C.teal,borderColor:C.teal}]}>
            {googleLegalOk&&<Ionicons name="checkmark" size={18} color="#fff"/>}
          </View>
          <Text style={[s.termsText,{color:T.text,flex:1,fontSize:13,lineHeight:19}]}>Ao usar o Google, aceito os Termos, a Política de Privacidade e a contribuição voluntária configurável.</Text>
        </Pressable>}
        <Pressable onPress={()=>setScreen('legal')} style={{marginBottom:14}}>
          <Text style={s.legalLink}>Termos e Privacidade</Text>
        </Pressable>

        <Pressable
          style={[
            s.googleCompact,
            {
              backgroundColor:T.surface,
              borderColor:T.border,
              opacity:loading ? .55 : 1
            }
          ]}
          disabled={loading}
          onPress={handleGoogleLogin}
        >
          <FontAwesome
            name="google"
            size={25}
            color="#4285F4"
          />

          <Text style={[s.googleText,{color:T.text}]}>
            Entrar com Google
          </Text>
        </Pressable>

        <Pressable onPress={()=>setScreen('register')}>
          <Txt tone="muted" style={s.loginFooter}>
            Ainda não tem conta?{' '}
            <Txt style={{color:C.teal,fontWeight:'800'}}>
              Criar conta
            </Txt>
          </Txt>
        </Pressable>

      </ScrollView>
    </ScreenShell>
  );
}


function Register({setScreen,onAuthenticated,deviceLegalAccepted}:{
  setScreen:(x:Screen)=>void;
  onAuthenticated:(data:any,isNew:boolean)=>void;
  deviceLegalAccepted:boolean;
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [ok,setOk]=useState(deviceLegalAccepted);
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [referralCode,setReferralCode]=useState('');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');

  async function handleRegister(){
    if(loading) return;

    const cleanName=name.trim();
    const normalizedEmail=email.trim().toLowerCase();

    if(!cleanName){
      setError('Informe seu nome.');
      return;
    }

    if(!normalizedEmail || !normalizedEmail.includes('@')){
      setError('Informe um e-mail válido.');
      return;
    }

    if(password.length < 8){
      setError('A senha deve ter pelo menos 8 caracteres.');
      return;
    }

    if(password !== confirmPassword){
      setError('As senhas não coincidem.');
      return;
    }

    if(!ok){
      setError(
        'Você precisa aceitar os Termos de Uso e a Política de Privacidade.'
      );
      return;
    }


    try{
      setLoading(true);
      setError('');

      const response=await labioApiFetch(`${LABIO_API}/auth/register`,{
        method:'POST',
        headers:{
          'Content-Type':'application/json'
        },
        body:JSON.stringify({
          name:cleanName,
          email:normalizedEmail,
          password,
          referral_code:referralCode.trim().toUpperCase() || null,
          legal_version:LEGAL_VERSION,
          terms_accepted:true,
          privacy_accepted:true,
          distributed_processing_accepted:true
          ,device_name:Device.modelName || Device.deviceName || 'LABIO Mobile'
          ,platform:Platform.OS
        })
      });

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          'Não foi possível criar a conta.'
        );
      }

      await AsyncStorage.setItem(
        'labio_access_token',
        data.access_token
      );
      rememberLabioAccessToken(data.access_token);

      await AsyncStorage.setItem(
        'labio_user',
        JSON.stringify(data.user)
      );

      console.log(
        '[LABIO AUTH] conta criada:',
        data.user.email
      );

      onAuthenticated(data,true);

    }catch(err:any){
      setError(
        err?.message ||
        'Erro ao conectar ao LABIO.NETWORK.'
      );

    }finally{
      setLoading(false);
    }
  }

  return (
    <ScreenShell>
      <ScrollView
        contentContainerStyle={[
          s.authContent,
          {padding:20,paddingBottom:24},
          {backgroundColor:T.bg}
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {!deviceLegalAccepted&&<Pressable
          onPress={()=>setScreen('login')}
          style={s.backRow}
        >
          <Ionicons
            name="chevron-back"
            size={29}
            color={T.text}
          />
        </Pressable>}


        <View
          style={[
            s.authBrand,
            {marginTop:0,marginBottom:16}
          ]}
        >
          <Logo size={58}/>

          <Text
            style={[
              s.authLabio,
              {
                fontSize:33,
                color:T.text
              }
            ]}
          >
            LABIO
          </Text>

          <Text
            style={[
              s.authMobile,
              {fontSize:24,marginTop:-5}
            ]}
          >
            Mobile
          </Text>
        </View>

        <Txt style={[s.authTitle,{fontSize:22,marginBottom:13}]}>
          Criar conta
        </Txt>

        <View style={{gap:9}}>
          <Field
            icon="person-outline"
            placeholder="Nome completo"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            compact
          />

          <Field
            icon="mail-outline"
            placeholder="E-mail"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            compact
          />

          <Field
            icon="lock-closed-outline"
            placeholder="Senha"
            secure
            value={password}
            onChangeText={setPassword}
            compact
          />

          <Field
            icon="lock-closed-outline"
            placeholder="Confirmar senha"
            secure
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            compact
          />

          <Field
            icon="gift-outline"
            placeholder="Código de convite (opcional)"
            value={referralCode}
            onChangeText={setReferralCode}
            autoCapitalize="characters"
            compact
          />
        </View>

        {!!error && (
          <Text
            style={{
              color:C.red,
              marginTop:14,
              fontSize:13,
              fontWeight:'600'
            }}
          >
            {error}
          </Text>
        )}

        <Pressable
          style={[s.terms,{gap:10,marginVertical:14}]}
          onPress={()=>setOk(!ok)}
        >
          <View
            style={[
              s.checkBox,
              ok && {
                backgroundColor:C.teal,
                borderColor:C.teal
              }
            ]}
          >
            {ok && (
              <Ionicons
                name="checkmark"
                size={18}
                color="#fff"
              />
            )}
          </View>

          <Text style={[s.termsText,{color:T.text,fontSize:13,lineHeight:18,flex:1}]}>Aceito os Termos, Privacidade e contribuição voluntária.</Text>
        </Pressable>

        <Pressable onPress={()=>setScreen('legal')} style={{marginLeft:35,marginTop:-10,marginBottom:12}}>
          <Text style={s.legalLink}>Termos e Privacidade</Text>
        </Pressable>

        <Primary
          title={loading ? 'CADASTRANDO...' : 'CADASTRAR'}
          onPress={handleRegister}
        />

        <Pressable onPress={()=>setScreen('login')}>
          <Txt style={[s.authFooter,{color:T.text,marginTop:20}]}>
            Já tem uma conta?{' '}
            <Txt style={{color:C.teal}}>
              Entrar
            </Txt>
          </Txt>
        </Pressable>

      </ScrollView>
    </ScreenShell>
  );
}


function formatLabioCredits(value:number){
  return Number(value || 0).toLocaleString('pt-BR',{
    minimumFractionDigits:2,
    maximumFractionDigits:2
  });
}

function positiveThreadCount(value:unknown):number|null{
  const parsed=Math.floor(Number(value));

  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : null;
}

function sharedCpuLimit(node:LabioNode|null|undefined):number{
  const total=positiveThreadCount(node?.cpu_threads);
  const shared=positiveThreadCount(node?.share_cpu_threads);

  if(shared && total){
    return Math.min(shared,total);
  }

  return shared || total || 1;
}

function resolveJobThreads(
  node:LabioNode|null|undefined,
  candidates:unknown[],
  fallback?:number
):number{
  const limit=sharedCpuLimit(node);
  const requested=
    candidates
      .map(positiveThreadCount)
      .find((value):value is number=>value !== null) ||
    positiveThreadCount(fallback) ||
    limit;

  return Math.min(requested,limit);
}


function Home({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();

  const [user,setUser]=useState<any|null>(null);
  const [node,setNode]=useState<any|null>(null);
  const [job,setJob]=useState<any|null>(null);
  const [accountError,setAccountError]=useState('');
  const networkSpin=useRef(new Animated.Value(0)).current;

  useEffect(()=>{
    const animation=Animated.loop(
      Animated.timing(networkSpin,{
        toValue:1,
        duration:6500,
        useNativeDriver:true
      })
    );

    animation.start();

    return ()=>{
      animation.stop();
      networkSpin.setValue(0);
    };
  },[networkSpin]);

  async function loadHome(refreshAccount=true){
    try{
      const token=await getLabioAccessToken();
      const storedNode=await AsyncStorage.getItem('labio_node');

      if(!token){
        return;
      }

      const headers={
        'Authorization':`Bearer ${token}`
      };

      const [meResponse,nodesResponse]=await Promise.all([
        refreshAccount ? labioApiFetch(`${LABIO_API}/auth/me`,{headers}) : Promise.resolve(null),
        labioApiFetch(`${LABIO_API}/me/nodes`,{headers})
      ]);

      const meData=meResponse ? await meResponse.json() : null;
      const nodesData=await nodesResponse.json();

      if(meResponse && !meResponse.ok){
        throw new Error(
          meData?.detail ||
          `Conta HTTP ${meResponse.status}`
        );
      }

      if(!nodesResponse.ok){
        throw new Error(
          nodesData?.detail ||
          `Nodes HTTP ${nodesResponse.status}`
        );
      }

      if(meData){
        setUser(meData);
        await AsyncStorage.setItem('labio_user',JSON.stringify(meData));
      }

      let currentNode=null;

      if(storedNode){
        const localNode=JSON.parse(storedNode);

        currentNode=nodesData.find(
          (x:any)=>x.id===localNode.id
        ) || null;
      }

      setNode(currentNode);

      if(currentNode?.current_job_id){
        const jobResponse=await labioApiFetch(
          `${LABIO_API}/jobs/${currentNode.current_job_id}`,
          {headers}
        );

        const jobData=await jobResponse.json();

        if(
          jobResponse.ok &&
          (
            jobData?.status === 'queued' ||
            jobData?.status === 'running'
          )
        ){
          setJob(jobData);
        }else{
          setJob(null);
        }
      }else{
        setJob(null);
      }

      setAccountError('');

    }catch(err:any){
      setAccountError(
        err?.message ||
        'Não foi possível atualizar a Home.'
      );
    }
  }

  useEffect(()=>{
    let mounted=true;
    let timer:any=null;

    async function refresh(refreshAccount=false){
      if(!mounted) return;
      await loadHome(refreshAccount);
    }

    Promise.all([
      AsyncStorage.getItem('labio_user'),
      AsyncStorage.getItem('labio_node')
    ]).then(([storedUser,storedNode])=>{
      if(!mounted) return;
      try{ if(storedUser) setUser(JSON.parse(storedUser)); }catch{}
      try{ if(storedNode) setNode(JSON.parse(storedNode)); }catch{}
    }).finally(()=>refresh(true));

    timer=setInterval(
      ()=>refresh(false),
      12000
    );

    return ()=>{
      mounted=false;

      if(timer){
        clearInterval(timer);
      }
    };
  },[setScreen]);

  const cpuTotal=Math.max(
    1,
    Number(node?.cpu_threads || 1)
  );

  const cpuShared=Math.max(
    1,
    Number(node?.share_cpu_threads || 1)
  );

  const activeJobThreads=job && (
    job.tool === 'fastp' ||
    job.tool === 'docking' ||
    isBlastTool(job.tool) ||
    isMmseqsTool(job.tool) ||
    isMafftTool(job.tool) ||
    isMuscleTool(job.tool) ||
    isClustaloTool(job.tool) ||
    isSeqKitTool(job.tool) ||
    isFeatureCountsTool(job.tool) ||
    isIqTreeTool(job.tool) ||
    isMinimap2Tool(job.tool) ||
    isSamtoolsTool(job.tool) ||
    isFreeSasaTool(job.tool) ||
    isOpenBabelTool(job.tool) ||
    isGromacsTool(job.tool)
  )
    ? resolveJobThreads(
        node,
        job.tool === 'fastp'
          ? [
              job?.input_data?.threads,
              job?.parameters?.threads,
              job?.resources?.threads
            ]
          : [
              job?.parameters?.threads,
              job?.resources?.threads,
              job?.input_data?.threads
            ],
        job.tool === 'fastp' ? 2 : undefined
      )
    : null;

  const memoryTotal=Math.max(
    0,
    Number(node?.memory_mb || 0)
  );

  const storageTotal=Math.max(
    0,
    Number(node?.storage_mb || 0)
  );

  const storageUsed=Math.max(
    0,
    Number(node?.storage_used_mb || 0)
  );

  const storageFree=Math.max(
    0,
    storageTotal-storageUsed
  );

  const memoryGb=(
    memoryTotal/1024
  ).toFixed(1);

  const storageFreeGb=(
    storageFree/1024
  ).toFixed(1);

  const battery=
    node?.battery_percent == null
      ? '--'
      : `${Math.round(Number(node.battery_percent))}%`;

  const progress=Math.max(
    0,
    Math.min(
      100,
      Number(job?.progress || 0)
    )
  );

  const jobTitle=
    job?.tool === 'mobile-basic'
      ? i18n.t('jobs.mobileProcessing')
      : job?.tool === 'docking'
        ? i18n.t('jobs.docking')
        : isBlastTool(job?.tool)
          ? 'BLASTN — DNA'
        : isMmseqsTool(job?.tool)
          ? 'MMseqs2 — Sequence Search'
        : isMafftTool(job?.tool)
          ? 'MAFFT — Multiple Alignment'
        : isMuscleTool(job?.tool)
          ? 'MUSCLE — Multiple Alignment'
        : isClustaloTool(job?.tool)
          ? 'Clustal Omega — Multiple Alignment'
        : isSeqKitTool(job?.tool)
          ? 'SeqKit — FASTA/FASTQ Toolkit'
        : isFeatureCountsTool(job?.tool)
          ? 'featureCounts — Quantificação de genes'
        : isIqTreeTool(job?.tool)
          ? 'IQ-TREE2 — Inferência filogenética leve'
        : isMinimap2Tool(job?.tool)
          ? 'minimap2 — Read Mapping'
        : isSamtoolsTool(job?.tool)
          ? 'SAMtools — Alignment Processing'
        : isBcftoolsTool(job?.tool)
          ? 'BCFtools — Variant Processing'
        : isBedtoolsTool(job?.tool)
          ? 'BEDTools — Genomic Intervals'
        : isFreeSasaTool(job?.tool)
          ? 'FreeSASA — Solvent Surface'
        : isReadQcTool(job?.tool)
          ? i18n.t('jobs.readQc')
          : job?.tool === 'python-scientific'
            ? i18n.t('jobs.pythonScientific')
            : job?.tool || i18n.t('jobs.genericJob');

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView
          contentContainerStyle={s.page}
          showsVerticalScrollIndicator={false}
        >
          <Header
            onMenu={()=>setScreen('menu')}
            onNotifications={()=>setScreen('notifications')}
          />

          <Card style={s.nodeCard}>
            <View style={{flex:1}}>
              <View style={s.statusRow}>
                <Text style={s.tealLabel}>
                  {node?.status==='online'
                    ? i18n.t('homeExtra.nodeActive')
                    : i18n.t('homeExtra.nodeOffline')
                  }
                </Text>

                <View
                  style={
                    node?.status==='online'
                      ? s.greenDot
                      : {
                          width:8,
                          height:8,
                          borderRadius:4,
                          backgroundColor:C.red
                        }
                  }
                />
              </View>

              <Txt style={s.online}>
                {node?.status==='online'
                  ? i18n.t('common.online')
                  : i18n.t('common.offline')
                }
              </Txt>

              <Txt tone="muted" style={s.bigMuted}>
                {job
                  ? i18n.t('homeExtra.processingTask')
                  : i18n.t('homeExtra.waitingJobs')
                }
              </Txt>
            </View>

            <View style={s.networkStatusVisual}>
              <View style={s.networkOrb}>
                <Animated.View
                  style={[
                    s.ring,
                    node?.status==='online' ? {
                      borderColor:dark ? '#214A49' : '#D8F1EC',
                      borderTopColor:C.teal,
                      borderRightColor:C.green
                    } : {
                      borderColor:dark ? '#4A222A' : '#FBE0E3',
                      borderTopColor:C.red,
                      borderRightColor:'#D92D3A'
                    },
                    {
                      transform:[{
                        rotate:networkSpin.interpolate({
                          inputRange:[0,1],
                          outputRange:['0deg','360deg']
                        })
                      }]
                    }
                  ]}
                />
                <View style={s.networkLogoCore}>
                  <Logo size={62}/>
                </View>
              </View>
            </View>
          </Card>

          <Card style={{marginTop:12}}>
            <Txt style={s.section}>{i18n.t('home.credits')}</Txt>

            <View style={s.between}>
              <View>
                <Txt style={s.balance}>
                  {formatLabioCredits(user?.credits || 0)}
                </Txt>

                <Text style={s.creditLabel}>
                  LABIO CREDITS
                </Text>

                {!!user?.email && (
                  <Txt tone="muted" style={s.meta}>
                    {user.email}
                  </Txt>
                )}

                {!!accountError && (
                  <Txt style={[s.meta,{color:C.red}]}>
                    {accountError}
                  </Txt>
                )}
              </View>

              <View
                style={[
                  s.coin,
                  {
                    backgroundColor:
                      dark ? '#123431' : C.mint
                  }
                ]}
              >
                <MaterialCommunityIcons
                  name="database-outline"
                  size={34}
                  color={C.teal}
                />
              </View>
            </View>
          </Card>

          {job ? (
            <Pressable onPress={()=>setScreen('job')}>
              <Card style={{marginTop:12}}>
                <Txt style={s.section}>
                  {i18n.t('home.currentActivity')}
                </Txt>

                <View style={s.jobRow}>
                  <View
                    style={[
                      s.jobIcon,
                      {
                        backgroundColor:
                          dark ? '#123431' : C.mint
                      }
                    ]}
                  >
                    <SoftwareJobIcon
                      tool={job?.tool}
                      status={job?.status}
                      size={42}
                    />
                  </View>

                  <View style={{flex:1}}>
                    <Txt style={s.jobTitle}>
                      {jobTitle}
                    </Txt>

                    <Txt tone="muted" style={s.meta}>
                      Job #{String(job.id).slice(0,8)}
                    </Txt>

                    <Txt tone="muted" style={s.meta}>
                      {job.status}
                    </Txt>

                    {activeJobThreads !== null && (
                      <Txt tone="muted" style={s.meta}>
                        {activeJobThreads} CPU threads
                      </Txt>
                    )}
                  </View>

                  <View>
                    <Text style={s.reward}>
                      +{formatLabioCredits(
                        Number(job.credits_reward || 0)
                      )}
                    </Text>

                    <Text style={s.rewardSub}>
                      {i18n.t('home.creditsWord')}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    s.track,
                    {
                      backgroundColor:
                        dark ? '#24364A' : '#D9F0EB'
                    }
                  ]}
                >
                  <View
                    style={[
                      s.fill,
                      {
                        width:`${progress}%`
                      }
                    ]}
                  />
                </View>

                <View style={s.between}>
                  <Txt tone="muted" style={s.meta}>
                    {i18n.t('jobs.runningStatus')}
                  </Txt>

                  <Txt style={s.percent}>
                    {progress.toFixed(0)}%
                  </Txt>
                </View>
              </Card>
            </Pressable>
          ) : (
            <Card style={{marginTop:12}}>
              <Txt style={s.section}>
                {i18n.t('home.currentActivity')}
              </Txt>

              <View
                style={{
                  alignItems:'center',
                  paddingVertical:18
                }}
              >
                <MaterialCommunityIcons
                  name="progress-clock"
                  size={34}
                  color={C.teal}
                />

                <Txt
                  style={{
                    fontWeight:'800',
                    marginTop:10
                  }}
                >
                  {i18n.t('home.noActivity')}
                </Txt>

                <Txt
                  tone="muted"
                  style={{
                    textAlign:'center',
                    marginTop:5
                  }}
                >
                  {i18n.t('home.waitingJob')}
                </Txt>
              </View>
            </Card>
          )}

          <Card style={{marginTop:12}}>
            <Txt style={s.section}>{i18n.t('home.deviceResources')}</Txt>
            <View style={s.metrics}>
              <View style={s.metric}>
                <MaterialCommunityIcons name="cpu-64-bit" size={22} color={C.teal}/>
                <Txt style={s.metricLabel}>CPU</Txt>
                <Txt style={s.metricValue}>{cpuShared}/{cpuTotal}</Txt>
                <Txt tone="muted" style={s.metricSub}>{i18n.t('home.shared')}</Txt>
              </View>
              <View style={s.metric}>
                <MaterialCommunityIcons name="memory" size={22} color={C.teal}/>
                <Txt style={s.metricLabel}>{i18n.t('home.memory')}</Txt>
                <Txt style={s.metricValue}>{memoryGb} GB</Txt>
                <Txt tone="muted" style={s.metricSub}>total</Txt>
              </View>
              <View style={s.metric}>
                <MaterialCommunityIcons name="harddisk" size={22} color={C.teal}/>
                <Txt style={s.metricLabel}>{i18n.t('home.storageShort')}</Txt>
                <Txt style={s.metricValue}>{storageFreeGb} GB</Txt>
                <Txt tone="muted" style={s.metricSub}>{i18n.t('home.freeLower')}</Txt>
              </View>
              <View style={s.metric}>
                <MaterialCommunityIcons name="battery" size={22} color={C.teal}/>
                <Txt style={s.metricLabel}>{i18n.t('node.battery')}</Txt>
                <Txt style={s.metricValue}>{battery}</Txt>
                <Txt tone="muted" style={s.metricSub}>{i18n.t('node.current')}</Txt>
              </View>
            </View>
          </Card>

          <Pressable
            onPress={()=>setScreen('node')}
            style={({pressed})=>[
              s.manage,
              dark ? {backgroundColor:'#121C2B',borderColor:'#25344A'} : {backgroundColor:'#EAF8F5',borderColor:'#BFE9E2'},
              pressed && {opacity:0.78}
            ]}
          >
            <View style={{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:dark ? '#123431' : '#DDF5F0'}}>
              <Logo size={34}/>
            </View>
            <View style={{flex:1}}>
              <Text style={[s.manageTitle,{color:dark ? '#F2F6FA' : C.navy}]}>{i18n.t('home.manageNode')}</Text>
              <Text style={[s.manageSub,{color:dark ? '#A8B6C8' : C.muted}]}>{i18n.t('home.adjustSharedResources')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={24} color={C.teal}/>
          </Pressable>

        </ScrollView>

        <BottomNav
          screen={screen}
          setScreen={setScreen}
        />
      </View>
    </ScreenShell>
  );
}


type LabioJobItem = {
  id:string;
  tool:string;
  tool_version?:string|null;
  status:string;
  progress:number;
  credits_reward:number;
  created_at?:string|null;
  started_at?:string|null;
  completed_at?:string|null;
  node_id?:string|null;
  node_name?:string|null;
};

let labioJobsSnapshot:LabioJobItem[]|null=null;
let labioCreditsSnapshot:{user:any;transactions:any[];referral:any;dailyChallenges:any}|null=null;


function DockingActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const spin = React.useRef(
    new Animated.Value(0)
  ).current;

  const pulse = React.useRef(
    new Animated.Value(1)
  ).current;

  React.useEffect(()=>{
    const spinLoop = Animated.loop(
      Animated.timing(
        spin,
        {
          toValue:1,
          duration:5000,
          useNativeDriver:true
        }
      )
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(
          pulse,
          {
            toValue:1.08,
            duration:900,
            useNativeDriver:true
          }
        ),
        Animated.timing(
          pulse,
          {
            toValue:1,
            duration:900,
            useNativeDriver:true
          }
        )
      ])
    );

    spinLoop.start();
    pulseLoop.start();

    return ()=>{
      spinLoop.stop();
      pulseLoop.stop();
    };
  },[spin,pulse]);

  const rotate = spin.interpolate({
    inputRange:[0,1],
    outputRange:['0deg','360deg']
  });

  return (
    <Animated.View
      style={{
        transform:[
          {rotate},
          {scale:pulse}
        ]
      }}
    >
      <MaterialCommunityIcons
        name="atom"
        size={size}
        color={color}
      />
    </Animated.View>
  );
}


function isReadQcTool(tool?:string|null){
  const x=(tool||'').toLowerCase();

  return (
    x==='fastp' ||
    x==='read-qc' ||
    x==='readqc'
  );
}

function isBlastTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();

  return ['blastn','blast-n','ncbi-blastn','ncbi-blast','blast','blastp',
    'blastx','tblastn','tblastx','psiblast','rpsblast','rpstblastn',
    'megablast','dc-megablast','blastn-short','blastp-short'].includes(x);
}

function blastProgram(tool?:string|null):'blastn'|'blastp'|'blastx'|'tblastn'|'tblastx'|'psiblast'|'rpsblast'|'rpstblastn'{
  const x=(tool||'').trim().toLowerCase();
  if(x==='blastp'||x==='blastp-short') return 'blastp';
  if(x==='blastx') return 'blastx';
  if(x==='tblastn') return 'tblastn';
  if(x==='tblastx') return 'tblastx';
  if(x==='psiblast') return 'psiblast';
  if(x==='rpsblast') return 'rpsblast';
  if(x==='rpstblastn') return 'rpstblastn';
  return 'blastn';
}

function isMmseqsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();

  return x==='mmseqs2' || x==='mmseqs';
}

function isMafftTool(tool?:string|null){
  return (tool||'').trim().toLowerCase()==='mafft';
}

function isMuscleTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='muscle' || x==='muscle5' || x==='muscle-5';
}

function isClustaloTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='clustalo' || x==='clustal-omega' || x==='clustalomega';
}

function isSeqKitTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='seqkit' || x==='seq-kit';
}

function isFeatureCountsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='featurecounts' || x==='feature-counts' || x==='subread-featurecounts';
}

function isIqTreeTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='iqtree2' || x==='iq-tree2' || x==='iqtree' || x==='iq-tree';
}

function isMinimap2Tool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='minimap2' || x==='minimap-2';
}

function isSamtoolsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='samtools' || x==='sam-tools';
}

function isBcftoolsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='bcftools' || x==='bcf-tools';
}

function isBedtoolsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='bedtools' || x==='bed-tools';
}

function isFreeSasaTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();

  return x==='freesasa' || x==='free-sasa';
}

function isOpenBabelTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='openbabel' || x==='open-babel' || x==='obabel';
}

function isGromacsTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='gromacs' || x==='gmx' || x==='molecular-dynamics';
}

function isSpadesTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='spades' || x==='spades.py' || x==='genome-assembly';
}

function isHyPhyTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='hyphy' || x==='hy-phy' || x==='phylogenetics';
}

function isBiopythonTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='biopython' || x==='bio-python';
}

function isRdkitTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='rdkit' || x==='brics' || x==='rdkit-brics';
}

function isMlInferenceTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='ml-inference' || x==='onnx-inference' || x==='labio-ml';
}

function isPythonScientificTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='python-scientific' || x==='python';
}

function isRScientificTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='r-scientific' || x==='r' || x==='rscript';
}

function isGninaTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();
  return x==='gnina' || x==='gnina-docking';
}

function isDockingTool(tool?:string|null){
  const x=(tool||'').trim().toLowerCase();

  return (
    x==='docking' ||
    x==='vina-docking' ||
    x==='vina'
  );
}

function MmseqsActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  const movement=React.useRef(new Animated.Value(0)).current;

  React.useEffect(()=>{
    const loop=Animated.loop(Animated.parallel([
      Animated.sequence([
        Animated.timing(pulse,{toValue:1.12,duration:650,useNativeDriver:true}),
        Animated.timing(pulse,{toValue:1,duration:650,useNativeDriver:true})
      ]),
      Animated.sequence([
        Animated.timing(movement,{toValue:1,duration:650,useNativeDriver:true}),
        Animated.timing(movement,{toValue:0,duration:650,useNativeDriver:true})
      ])
    ]));

    loop.start();
    return ()=>loop.stop();
  },[movement,pulse]);

  const translateX=movement.interpolate({
    inputRange:[0,1],
    outputRange:[-2,2]
  });

  return (
    <Animated.View style={{transform:[{translateX},{scale:pulse}]}}>
      <MaterialCommunityIcons name="database-search" size={size} color={color}/>
    </Animated.View>
  );
}

function BlastActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  const rotate=React.useRef(new Animated.Value(0)).current;

  React.useEffect(()=>{
    const pulseLoop=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1.12,duration:700,useNativeDriver:true}),
      Animated.timing(pulse,{toValue:1,duration:700,useNativeDriver:true})
    ]));
    const rotateLoop=Animated.loop(
      Animated.timing(rotate,{toValue:1,duration:4000,useNativeDriver:true})
    );
    pulseLoop.start();
    rotateLoop.start();
    return ()=>{
      pulseLoop.stop();
      rotateLoop.stop();
    };
  },[pulse,rotate]);

  const rotateY=rotate.interpolate({
    inputRange:[0,0.5,1],
    outputRange:['0deg','180deg','360deg']
  });

  return (
    <Animated.View style={{transform:[{rotateY},{scale:pulse}]}}>
      <MaterialCommunityIcons name="dna" size={size} color={color}/>
    </Animated.View>
  );
}

function MlActivityIcon({
  size=34,
  color='#A21CAF'
}:{
  size?:number;
  color?:string;
}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  const movement=React.useRef(new Animated.Value(0)).current;

  React.useEffect(()=>{
    const loop=Animated.loop(Animated.parallel([
      Animated.sequence([
        Animated.timing(pulse,{toValue:1.14,duration:700,useNativeDriver:true}),
        Animated.timing(pulse,{toValue:1,duration:700,useNativeDriver:true})
      ]),
      Animated.sequence([
        Animated.timing(movement,{toValue:1,duration:700,useNativeDriver:true}),
        Animated.timing(movement,{toValue:0,duration:700,useNativeDriver:true})
      ])
    ]));

    loop.start();
    return ()=>loop.stop();
  },[movement,pulse]);

  const translateY=movement.interpolate({
    inputRange:[0,1],
    outputRange:[1,-2]
  });

  return (
    <Animated.View style={{transform:[{translateY},{scale:pulse}]}}>
      <MaterialCommunityIcons name="brain" size={size} color={color}/>
    </Animated.View>
  );
}

function MafftActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  const movement=React.useRef(new Animated.Value(0)).current;

  React.useEffect(()=>{
    const loop=Animated.loop(Animated.parallel([
      Animated.sequence([
        Animated.timing(
          pulse,
          {toValue:1.12,duration:650,useNativeDriver:true}
        ),
        Animated.timing(
          pulse,
          {toValue:1,duration:650,useNativeDriver:true}
        )
      ]),
      Animated.sequence([
        Animated.timing(
          movement,
          {toValue:1,duration:650,useNativeDriver:true}
        ),
        Animated.timing(
          movement,
          {toValue:0,duration:650,useNativeDriver:true}
        )
      ])
    ]));

    loop.start();
    return ()=>loop.stop();
  },[movement,pulse]);

  const translateX=movement.interpolate({
    inputRange:[0,1],
    outputRange:[-3,3]
  });

  return (
    <Animated.View style={{transform:[{translateX},{scale:pulse}]}}>
      <MaterialCommunityIcons
        name="format-align-center"
        size={size}
        color={color}
      />
    </Animated.View>
  );
}

function FreeSasaActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  const rotate=React.useRef(new Animated.Value(0)).current;

  React.useEffect(()=>{
    const loop=Animated.loop(Animated.parallel([
      Animated.sequence([
        Animated.timing(
          pulse,
          {toValue:1.14,duration:700,useNativeDriver:true}
        ),
        Animated.timing(
          pulse,
          {toValue:1,duration:700,useNativeDriver:true}
        )
      ]),
      Animated.timing(
        rotate,
        {toValue:1,duration:4500,useNativeDriver:true}
      )
    ]));

    loop.start();
    return ()=>loop.stop();
  },[pulse,rotate]);

  const rotation=rotate.interpolate({
    inputRange:[0,1],
    outputRange:['0deg','360deg']
  });

  return (
    <Animated.View style={{transform:[{rotate:rotation},{scale:pulse}]}}>
      <MaterialCommunityIcons
        name="water-percent"
        size={size}
        color={color}
      />
    </Animated.View>
  );
}

function ReadQcActivityIcon({
  size=34,
  color=C.teal
}:{
  size?:number;
  color?:string;
}){
  const pulse = React.useRef(
    new Animated.Value(1)
  ).current;

  const movement = React.useRef(
    new Animated.Value(0)
  ).current;

  React.useEffect(()=>{
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(
          pulse,
          {
            toValue:1.10,
            duration:650,
            useNativeDriver:true
          }
        ),
        Animated.timing(
          pulse,
          {
            toValue:1,
            duration:650,
            useNativeDriver:true
          }
        )
      ])
    );

    const movementLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(
          movement,
          {
            toValue:1,
            duration:700,
            useNativeDriver:true
          }
        ),
        Animated.timing(
          movement,
          {
            toValue:0,
            duration:700,
            useNativeDriver:true
          }
        )
      ])
    );

    pulseLoop.start();
    movementLoop.start();

    return ()=>{
      pulseLoop.stop();
      movementLoop.stop();
    };
  },[pulse,movement]);

  const translateY = movement.interpolate({
    inputRange:[0,1],
    outputRange:[2,-3]
  });

  return (
    <Animated.View
      style={{
        transform:[
          {translateY},
          {scale:pulse}
        ]
      }}
    >
      <MaterialCommunityIcons
        name="file-check-outline"
        size={size}
        color={color}
      />
    </Animated.View>
  );
}

function softwareIconColor(
  tool?:string|null,
  failed=false
){
  if(failed) return C.red;
  if(isDockingTool(tool)) return '#7C3AED';
  if(isBlastTool(tool)) return '#2563EB';
  if(isMmseqsTool(tool)) return '#D97706';
  if(isMafftTool(tool)) return '#0891B2';
  if(isMuscleTool(tool)) return '#0D9488';
  if(isClustaloTool(tool)) return '#4F46E5';
  if(isSeqKitTool(tool)) return '#0284C7';
  if(isFeatureCountsTool(tool)) return '#C2410C';
  if(isIqTreeTool(tool)) return '#7C3AED';
  if(isFreeSasaTool(tool)) return '#DB2777';
  if(isOpenBabelTool(tool)) return '#7C3AED';
  if(isGromacsTool(tool)) return '#EA580C';
  if(isSpadesTool(tool)) return '#16A34A';
  if(isHyPhyTool(tool)) return '#0F766E';
  if(isBiopythonTool(tool)) return '#2563EB';
  if(isRdkitTool(tool)) return '#E11D48';
  if(isMlInferenceTool(tool)) return '#A21CAF';
  if(isPythonScientificTool(tool)) return '#3776AB';
  if(isRScientificTool(tool)) return '#276DC3';
  if(isGninaTool(tool)) return '#9333EA';
  if(isReadQcTool(tool)) return '#059669';
  return C.teal;
}

function SoftwareJobIcon({
  tool,
  status,
  size=34
}:{
  tool?:string|null;
  status?:string|null;
  size?:number;
}){
  const color=softwareIconColor(
    tool,
    status==='failed'
  );
  const animated=(
    status==='running' ||
    status==='assigned'
  );

  if(status==='failed'){
    const visual=jobPresentation(tool||'');

    return (
      <View style={{width:size,height:size}}>
        <MaterialCommunityIcons
          name={visual.icon as any}
          size={size}
          color={color}
        />
        <MaterialCommunityIcons
          name="alert-circle"
          size={Math.max(13,Math.round(size*0.42))}
          color={C.red}
          style={{
            position:'absolute',
            right:-3,
            bottom:-2,
            backgroundColor:'#FFFFFF',
            borderRadius:size
          }}
        />
      </View>
    );
  }

  if(animated && isDockingTool(tool)){
    return <DockingActivityIcon size={size} color={color}/>;
  }

  if(animated && isBlastTool(tool)){
    if(blastProgram(tool)==='blastn'){
      return <BlastActivityIcon size={size} color={color}/>;
    }
    return <BlastProgramActivityIcon tool={tool} size={size} color={color}/>;
  }

  if(animated && isMmseqsTool(tool)){
    return <MmseqsActivityIcon size={size} color={color}/>;
  }

  if(animated && isMafftTool(tool)){
    return <MafftActivityIcon size={size} color={color}/>;
  }

  if(animated && isMuscleTool(tool)){
    return <MafftActivityIcon size={size} color={color}/>;
  }

  if(animated && isClustaloTool(tool)){
    return <MafftActivityIcon size={size} color={color}/>;
  }

  if(animated && isSeqKitTool(tool)){
    return <ReadQcActivityIcon size={size} color={color}/>;
  }

  if(animated && isFeatureCountsTool(tool)){
    return <ReadQcActivityIcon size={size} color={color}/>;
  }

  if(animated && isIqTreeTool(tool)){
    return <MlActivityIcon size={size} color={color}/>;
  }

  if(animated && isFreeSasaTool(tool)){
    return <FreeSasaActivityIcon size={size} color={color}/>;
  }

  if(animated && isReadQcTool(tool)){
    return <ReadQcActivityIcon size={size} color={color}/>;
  }

  if(animated && isMlInferenceTool(tool)){
    return <MlActivityIcon size={size} color={color}/>;
  }

  const visual=jobPresentation(tool||'');

  return (
    <MaterialCommunityIcons
      name={visual.icon as any}
      size={size}
      color={color}
    />
  );
}

function BlastProgramActivityIcon({tool,size,color}:{tool?:string|null;size:number;color:string}){
  const pulse=React.useRef(new Animated.Value(1)).current;
  React.useEffect(()=>{
    const loop=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1.15,duration:600,useNativeDriver:true}),
      Animated.timing(pulse,{toValue:1,duration:600,useNativeDriver:true})
    ]));
    loop.start();
    return ()=>loop.stop();
  },[pulse]);
  const visual=jobPresentation(tool||'');
  return <Animated.View style={{transform:[{scale:pulse}]}}>
    <MaterialCommunityIcons name={visual.icon as any} size={size} color={color}/>
  </Animated.View>;
}


function jobPresentation(tool:string){
  const x=(tool||'').toLowerCase();

  if(isBlastTool(x)){
    const program=blastProgram(x);
    const taskLabels:any={
      megablast:['MegaBLAST — DNA semelhante','relation-many-to-many'],
      'dc-megablast':['DC-MegaBLAST — DNA distante','vector-link'],
      'blastn-short':['BLASTN Short — Sequências curtas','selection-search'],
      'blastp-short':['BLASTP Short — Peptídeos','protein-outline']
    };
    const labels:any={
      blastn:['BLASTN — DNA','dna'],
      blastp:['BLASTP — Proteína','protein'],
      blastx:['BLASTX — DNA → Proteína','translate'],
      tblastn:['TBLASTN — Proteína → DNA','swap-horizontal-bold'],
      tblastx:['TBLASTX — DNA traduzido','sync'],
      psiblast:['PSI-BLAST — Famílias proteicas','layers-search'],
      rpsblast:['RPS-BLAST — Domínios','database-search'],
      rpstblastn:['RPS-TBLASTN — Domínios traduzidos','database-sync']
    };
    return {
      title:(taskLabels[x] || labels[program])[0],
      category:i18n.t('jobs.bioinformatics'),
      icon:(taskLabels[x] || labels[program])[1]
    };
  }

  if(isMmseqsTool(x)){
    return {
      title:'MMseqs2 — Sequence Search',
      category:i18n.t('jobs.bioinformatics'),
      icon:'database-search'
    };
  }

  if(isMafftTool(x)){
    return {
      title:'MAFFT — Multiple Alignment',
      category:i18n.t('jobs.bioinformatics'),
      icon:'format-align-center'
    };
  }

  if(isMuscleTool(x)){
    return {
      title:'MUSCLE — Multiple Alignment',
      category:i18n.t('jobs.bioinformatics'),
      icon:'format-align-justify'
    };
  }

  if(isClustaloTool(x)){
    return {
      title:'Clustal Omega — Multiple Alignment',
      category:i18n.t('jobs.bioinformatics'),
      icon:'align-horizontal-left'
    };
  }

  if(isSeqKitTool(x)){
    return {
      title:'SeqKit — FASTA/FASTQ Toolkit',
      category:i18n.t('jobs.bioinformatics'),
      icon:'dna'
    };
  }

  if(isFeatureCountsTool(x)){
    return {
      title:'featureCounts — Quantificação de genes',
      category:'Transcriptômica',
      icon:'chart-box-outline'
    };
  }

  if(isIqTreeTool(x)){
    return {
      title:'IQ-TREE2 — Inferência filogenética leve',
      category:'Filogenia molecular',
      icon:'family-tree'
    };
  }

  if(isMinimap2Tool(x)){
    return {
      title:'minimap2 — Read Mapping',
      category:i18n.t('jobs.genomics'),
      icon:'map-marker-path'
    };
  }

  if(isSamtoolsTool(x)){
    return {
      title:'SAMtools — Alignment Processing',
      category:i18n.t('jobs.genomics'),
      icon:'file-table-outline'
    };
  }

  if(isBcftoolsTool(x)){
    return {
      title:'BCFtools — Variant Processing',
      category:i18n.t('jobs.genomics'),
      icon:'dna'
    };
  }

  if(isBedtoolsTool(x)){
    return {
      title:'BEDTools — Genomic Intervals',
      category:i18n.t('jobs.genomics'),
      icon:'vector-intersection'
    };
  }

  if(isFreeSasaTool(x)){
    return {
      title:'FreeSASA — Solvent Surface',
      category:i18n.t('jobs.structuralBioinformatics'),
      icon:'water-percent'
    };
  }

  if(isOpenBabelTool(x)){
    return {
      title:'Open Babel — Molecular Conversion',
      category:'Quimioinformática',
      icon:'flask-outline'
    };
  }

  if(isGromacsTool(x)){
    return {
      title:'GROMACS — Molecular Dynamics',
      category:i18n.t('jobs.molecularSimulation'),
      icon:'chart-bubble'
    };
  }

  if(isSpadesTool(x)){
    return {
      title:'SPAdes — Genome Assembly',
      category:i18n.t('jobs.genomics'),
      icon:'puzzle-outline'
    };
  }

  if(isHyPhyTool(x)){
    return {
      title:'HyPhy — Molecular Evolution',
      category:i18n.t('jobs.evolutionaryBioinformatics'),
      icon:'source-branch'
    };
  }

  if(isBiopythonTool(x)){
    return {
      title:'Biopython — Sequence Toolkit',
      category:i18n.t('jobs.bioinformatics'),
      icon:'language-python'
    };
  }

  if(isRdkitTool(x)){
    return {
      title:x==='brics' || x==='rdkit-brics' ? 'RDKit — BRICS' : 'RDKit — Quimioinformática',
      category:'Quimioinformática',
      icon:x==='brics' || x==='rdkit-brics' ? 'vector-link' : 'hexagon-multiple-outline'
    };
  }

  if(isMlInferenceTool(x)){
    return {
      title:'LABIO ML — Inferência local',
      category:i18n.t('jobs.artificialIntelligence'),
      icon:'brain'
    };
  }

  if(isGninaTool(x)){
    return {
      title:'GNINA — AI Molecular Docking',
      category:i18n.t('jobs.structuralBioinformatics'),
      icon:'brain'
    };
  }

  if(isReadQcTool(x)){
    return {
      title:i18n.t('jobs.readQc'),
      category:i18n.t('jobs.bioinformatics'),
      icon:'file-check-outline'
    };
  }

  if(isDockingTool(x)){
    return {
      title:i18n.t('jobs.docking'),
      category:i18n.t('jobs.structuralBioinformatics'),
      icon:'atom'
    };
  }

  if(isPythonScientificTool(x)){
    return {
      title:i18n.t('jobs.pythonScientific'),
      category:i18n.t('jobs.scientificComputing'),
      icon:'language-python'
    };
  }

  if(isRScientificTool(x)){
    return {
      title:'R — Scientific Computing',
      category:i18n.t('jobs.scientificComputing'),
      icon:'language-r'
    };
  }

  if(x==='mobile-basic'){
    return {
      title:i18n.t('jobs.distributedComputing'),
      category:'LABIO Network',
      icon:'cellphone'
    };
  }

  if(
    x.startsWith('ai-') ||
    x.startsWith('ml-') ||
    x.includes('machine-learning') ||
    x.includes('artificial-intelligence')
  ){
    return {
      title:'AI / Machine Learning',
      category:i18n.t('jobs.artificialIntelligence'),
      icon:'brain'
    };
  }

  if(x.includes('genome') || x.includes('assembly')){
    return {
      title:i18n.t('jobs.genomeAssembly'),
      category:i18n.t('jobs.genomics'),
      icon:'dna'
    };
  }

  if(x.includes('alignment') || x.includes('align')){
    return {
      title:i18n.t('jobs.sequenceAlignment'),
      category:i18n.t('jobs.bioinformatics'),
      icon:'file-document-outline'
    };
  }

  if(x.includes('gromacs') || x.includes('molecular-dynamics')){
    return {
      title:i18n.t('jobs.molecularDynamics'),
      category:i18n.t('jobs.molecularSimulation'),
      icon:'atom'
    };
  }

  if(x.includes('phylo')){
    return {
      title:i18n.t('jobs.phylogeny'),
      category:i18n.t('jobs.evolutionaryBioinformatics'),
      icon:'source-branch'
    };
  }

  if(x.includes('protein')){
    return {
      title:i18n.t('jobs.proteinAnalysis'),
      category:i18n.t('jobs.proteomics'),
      icon:'molecule'
    };
  }

  return {
    title:tool || i18n.t('jobs.genericJob'),
    category:i18n.t('jobs.scientificComputing'),
    icon:'flask-outline'
  };
}

function formatJobDate(value?:string|null){
  if(!value) return '—';

  try{
    return new Date(value).toLocaleString(
      i18n.language === 'en'
        ? 'en-US'
        : i18n.language === 'es'
          ? 'es-ES'
          : 'pt-BR'
    );
  }catch{
    return value;
  }
}

function jobStatusLabel(status:string){
  if(status==='queued') return i18n.t('jobs.queued');
  if(status==='running') return i18n.t('jobs.runningStatus');
  if(status==='completed') return i18n.t('jobs.completedStatus');
  if(status==='failed') return i18n.t('jobs.failedStatus');
  return status;
}

function Jobs({
  screen,
  setScreen,
  setSelectedJobId
}:{
  screen:Screen;
  setScreen:(x:Screen)=>void;
  setSelectedJobId:(id:string|null)=>void;
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [tab,setTab]=useState<'active'|'running'|'completed'|'failed'>('active');
  const [jobs,setJobs]=useState<LabioJobItem[]>(()=>labioJobsSnapshot || []);
  const [loading,setLoading]=useState(labioJobsSnapshot===null);
  const [error,setError]=useState('');

  useEffect(()=>{
    let mounted=true;

    AsyncStorage.getItem('labio_jobs_initial_tab')
      .then(async initialTab=>{
        if(mounted && initialTab==='completed'){
          setTab('completed');
        }

        if(initialTab){
          await AsyncStorage.removeItem(
            'labio_jobs_initial_tab'
          );
        }
      })
      .catch(()=>{});

    return ()=>{
      mounted=false;
    };
  },[]);

  useEffect(()=>{
    let mounted=true;

    async function loadJobs(){
      try{
        const token=await AsyncStorage.getItem(
          'labio_access_token'
        );

        if(!token){
          throw new Error('Sessão não encontrada.');
        }

        const response=await labioApiFetch(
          `${LABIO_API}/me/jobs`,
          {
            headers:{
              'Authorization':`Bearer ${token}`
            }
          }
        );

        const data=await response.json();

        if(!response.ok){
          throw new Error(
            data?.detail ||
            `Jobs HTTP ${response.status}`
          );
        }

        if(mounted){
          const nextJobs=Array.isArray(data) ? data : [];
          labioJobsSnapshot=nextJobs;
          setJobs(nextJobs);
          setError('');
        }

      }catch(err:any){
        if(mounted){
          setError(
            err?.message ||
            'Não foi possível carregar os Jobs.'
          );
        }

      }finally{
        if(mounted){
          setLoading(false);
        }
      }
    }

    loadJobs();

    const timer=setInterval(
      loadJobs,
      12000
    );

    return ()=>{
      mounted=false;
      clearInterval(timer);
    };
  },[]);

  const activeJobs=jobs.filter(
    j=>j.status==='queued' || j.status==='running'
  );

  const runningJobs=jobs.filter(
    j=>j.status==='running'
  );

  const completedJobs=jobs.filter(
    j=>j.status==='completed'
  );

  const failedJobs=jobs.filter(
    j=>j.status==='failed'
  );

  const filteredJobs =
    tab==='active'
      ? activeJobs
      : tab==='running'
        ? runningJobs
        : tab==='completed'
          ? completedJobs
          : failedJobs;

  const tabCounts:any={
    active:activeJobs.length,
    running:runningJobs.length,
    completed:completedJobs.length,
    failed:failedJobs.length
  };

  const jobTabs:any[]=[
    ['active',i18n.t('jobs.active'),C.blue],
    ['running',i18n.t('jobs.running'),C.orange],
    ['completed',i18n.t('jobs.completed'),C.green],
    ['failed',i18n.t('jobs.failed'),C.red]
  ];
  const activeTabColor=jobTabs.find(([key])=>key===tab)?.[2] || C.blue;

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView contentContainerStyle={s.page}>
          <Header
            onMenu={()=>setScreen('menu')}
            onNotifications={()=>setScreen('notifications')}
          />

          <Txt style={s.pageTitle}>
            {i18n.t('jobs.title')}
          </Txt>

          <Txt tone="muted" style={s.pageSub}>
            {i18n.t('jobs.subtitle')}
          </Txt>

          <View
            style={[
              s.tabs,
              {
                backgroundColor:T.tab,
                borderColor:T.border
              }
            ]}
          >
            {jobTabs.map(([key,label,color])=>(
              <Pressable
                key={key}
                onPress={()=>setTab(key)}
                style={[
                  s.tab,
                  tab===key && s.tabOn,
                  tab===key && {borderBottomColor:color}
                ]}
              >
                <Text
                  style={[
                    s.tabText,
                    {
                      color:
                        tab===key
                          ? color
                          : T.text
                    }
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Txt style={[s.activeTitle,{color:activeTabColor}]}>
            {tab} ({tabCounts[tab] || 0})
          </Txt>

          {loading && (
            <Card>
              <Txt tone="muted">
                {i18n.t('jobs.loading')}
              </Txt>
            </Card>
          )}

          {!!error && (
            <Card>
              <Txt style={{color:C.red,fontWeight:'700'}}>
                {error}
              </Txt>
            </Card>
          )}

          {!loading &&
           !error &&
           filteredJobs.length===0 && (
            <Card>
              <Txt style={s.jobTitle}>
                {i18n.t('jobs.emptyTitle')}
              </Txt>
              <Txt
                tone="muted"
                style={{marginTop:6}}
              >
                {i18n.t('jobs.emptySubtitle')}
              </Txt>
            </Card>
          )}

          {filteredJobs.map(job=>{
            const visual=jobPresentation(job.tool);

            const statusColor =
              job.status==='failed'
                ? C.red
                : job.status==='running'
                  ? C.orange
                  : job.status==='completed'
                    ? C.green
                    : C.teal;

            return (
              <Pressable
                key={job.id}
                onPress={()=>{
                  setSelectedJobId(job.id);
                  setScreen('job');
                }}
              >
                <Card style={s.jobCard}>
                  <View
                    style={[
                      s.jobIcon,
                      {backgroundColor:T.soft}
                    ]}
                  >
                    <SoftwareJobIcon
                      tool={job.tool}
                      status={job.status}
                      size={34}
                    />
                  </View>

                  <View style={{flex:1}}>
                    <Txt style={s.jobTitle}>
                      {visual.title}
                    </Txt>

                    <Txt tone="muted" style={s.meta}>
                      Job #{job.id.slice(0,8)}
                    </Txt>

                    <Txt tone="muted" style={s.meta}>
                      {i18n.t('jobs.receivedAt')} {formatJobDate(job.created_at)}
                    </Txt>

                    {!!job.node_name && (
                      <Txt tone="muted" style={s.meta}>
                        {i18n.t('jobs.nodeLabel')}: {job.node_name}
                      </Txt>
                    )}

                    <View
                      style={[
                        s.tag,
                        {backgroundColor:T.tagBlue}
                      ]}
                    >
                      <Text
                        style={[
                          s.tagText,
                          {color:dark?'#B6CBF4':C.navy}
                        ]}
                      >
                        {visual.category}
                      </Text>
                    </View>
                  </View>

                  <View style={{alignItems:'flex-end'}}>
                    <Txt
                      style={{
                        color:statusColor,
                        fontWeight:'800'
                      }}
                    >
                      {jobStatusLabel(job.status)}
                    </Txt>

                    <Txt
                      tone="muted"
                      style={[
                        s.meta,
                        {marginTop:8}
                      ]}
                    >
                      {Math.round(job.progress || 0)}%
                    </Txt>

                    <Txt
                      style={{
                        color:C.green,
                        fontWeight:'800',
                        marginTop:6
                      }}
                    >
                      +{job.credits_reward || 0}
                    </Txt>
                  </View>
                </Card>
              </Pressable>
            );
          })}

          <Pressable
            onPress={()=>setScreen('jobs-help')}
            style={[
              s.infoBox,
              {
                backgroundColor:dark?'#10284A':'#EAF2FF',
                borderColor:dark?'#244D82':'#CFE0FF'
              }
            ]}
          >
            <Text style={[s.infoI,{backgroundColor:C.blue}]}>i</Text>

            <View style={{flex:1}}>
              <Txt style={s.infoTitle}>
                {i18n.t('jobs.howJobsWork')}
              </Txt>

              <Txt
                tone="muted"
                style={s.infoSub}
              >
                {i18n.t('jobs.howJobsWorkSub')}
              </Txt>
            </View>

            <Ionicons
              name="chevron-forward"
              size={24}
              color={C.blue}
            />
          </Pressable>
        </ScrollView>

        <BottomNav
          screen={screen}
          setScreen={setScreen}
        />
      </View>
    </ScreenShell>
  );
}

function JobsHelp({
  screen,
  setScreen
}:{
  screen:Screen;
  setScreen:(x:Screen)=>void;
}){
  const {dark}=useTheme();
  const language=(['pt-BR','en','es'].includes(i18n.language) ? i18n.language : 'pt-BR') as 'pt-BR'|'en'|'es';
  const helpCopy={
    'pt-BR':{title:'Como funcionam os Jobs?',subtitle:'Entenda como uma tarefa científica percorre a LABIO Network.',controlTitle:'Você controla os recursos',controlText:'Nenhum Job pode usar mais CPU, memória ou armazenamento do que você disponibilizou nas configurações do Nó.',cleanupTitle:'Limpeza automática',cleanupText:'Depois que o servidor aceita o resultado — ou registra uma falha — os arquivos de entrada, saída e trabalho do Job são apagados automaticamente do aparelho. As ferramentas instaladas permanecem disponíveis.',back:'VOLTAR AOS JOBS',steps:[['1. O pesquisador envia o Job','A tarefa é enviada pelo Workspace com a ferramenta, os dados e os recursos necessários.'],['2. A rede escolhe um dispositivo','O LABIO procura um aparelho online e compatível, respeitando bateria, rede, memória, armazenamento e CPUs compartilhadas.'],['3. O processamento acontece localmente','O aplicativo baixa somente os dados necessários e executa a ferramenta no dispositivo. O usuário continua no controle e pode pausar novos Jobs.'],['4. O progresso é atualizado','A Atividade Atual mostra a ferramenta, o andamento, as threads utilizadas e o status da execução.'],['5. Resultado e créditos','Quando termina, o resultado volta ao Workspace, aparece no Histórico e os créditos correspondentes são registrados.']]},
    en:{title:'How do Jobs work?',subtitle:'See how a scientific task moves through the LABIO Network.',controlTitle:'You control the resources',controlText:'No Job can use more CPU, memory, or storage than you make available in Node settings.',cleanupTitle:'Automatic cleanup',cleanupText:'After the server accepts the result — or records a failure — Job input, output, and working files are automatically deleted from the device. Installed tools remain available.',back:'BACK TO JOBS',steps:[['1. The researcher submits the Job','The Workspace sends the task with its tool, data, and required resources.'],['2. The network selects a device','LABIO finds an online compatible device while respecting battery, network, memory, storage, and shared CPU limits.'],['3. Processing runs locally','The app downloads only the required data and runs the tool on the device. The user remains in control and can pause new Jobs.'],['4. Progress is updated','Current Activity shows the tool, progress, threads in use, and execution status.'],['5. Result and credits','When finished, the result returns to the Workspace, appears in History, and the corresponding credits are recorded.']]},
    es:{title:'¿Cómo funcionan los Jobs?',subtitle:'Mira cómo una tarea científica recorre LABIO Network.',controlTitle:'Tú controlas los recursos',controlText:'Ningún Job puede usar más CPU, memoria o almacenamiento de lo que permitiste en la configuración del Nodo.',cleanupTitle:'Limpieza automática',cleanupText:'Cuando el servidor acepta el resultado — o registra un fallo — los archivos de entrada, salida y trabajo del Job se eliminan automáticamente del dispositivo. Las herramientas instaladas permanecen disponibles.',back:'VOLVER A LOS JOBS',steps:[['1. El investigador envía el Job','El Workspace envía la tarea con la herramienta, los datos y los recursos necesarios.'],['2. La red selecciona un dispositivo','LABIO busca un dispositivo compatible en línea y respeta los límites de batería, red, memoria, almacenamiento y CPU compartida.'],['3. El procesamiento ocurre localmente','La app descarga solo los datos necesarios y ejecuta la herramienta en el dispositivo. El usuario mantiene el control y puede pausar nuevos Jobs.'],['4. El progreso se actualiza','Actividad Actual muestra la herramienta, el progreso, los hilos utilizados y el estado de ejecución.'],['5. Resultado y créditos','Al finalizar, el resultado vuelve al Workspace, aparece en el Historial y se registran los créditos correspondientes.']]}
  } as const;
  const copy=helpCopy[language];
  const visuals:any[]=[['cloud-upload-outline',C.blue],['tune-variant',C.purple],['cellphone-cog',C.orange],['chart-timeline-variant-shimmer',C.cyan],['check-decagram-outline',C.green]];
  const steps=copy.steps.map((item,index)=>({icon:visuals[index][0],color:visuals[index][1],title:item[0],text:item[1]}));

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView
          key="jobs-help"
          contentOffset={{x:0,y:0}}
          contentContainerStyle={s.page}
        >
          <Header
            back
            onBack={()=>setScreen('jobs')}
            onNotifications={()=>setScreen('notifications')}
          />

          <Txt style={s.pageTitle}>{copy.title}</Txt>
          <Txt tone="muted" style={s.pageSub}>{copy.subtitle}</Txt>

          <View style={{gap:12}}>
            {steps.map(step=>(
              <Card key={step.title} style={{flexDirection:'row',gap:14,padding:16}}>
                <View style={[s.helpStepIcon,{backgroundColor:`${step.color}18`}]}>
                  <MaterialCommunityIcons
                    name={step.icon as any}
                    size={27}
                    color={step.color}
                  />
                </View>
                <View style={{flex:1}}>
                  <Txt style={{fontSize:15,fontWeight:'800'}}>{step.title}</Txt>
                  <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:5}}>
                    {step.text}
                  </Txt>
                </View>
              </Card>
            ))}
          </View>

          <View style={[s.helpControl,{backgroundColor:dark?'#231B3D':'#F4EEFF',borderColor:dark?'#4B3775':'#E3D4FF'}]}>
            <MaterialCommunityIcons name="shield-check-outline" size={30} color={C.purple}/>
            <View style={{flex:1}}>
              <Txt style={{fontWeight:'800'}}>{copy.controlTitle}</Txt>
              <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:4}}>
                {copy.controlText}
              </Txt>
            </View>
          </View>

          <View style={[s.helpControl,{backgroundColor:dark?'#172E34':'#EAF8F7',borderColor:dark?'#26525C':'#C8ECE8',marginTop:12}]}>
            <MaterialCommunityIcons name="delete-sweep-outline" size={30} color={C.teal}/>
            <View style={{flex:1}}>
              <Txt style={{fontWeight:'800'}}>{copy.cleanupTitle}</Txt>
              <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:4}}>{copy.cleanupText}</Txt>
            </View>
          </View>

          <Pressable onPress={()=>setScreen('jobs')} style={[s.outline,{borderColor:C.blue,marginTop:14}]}>
            <Text style={[s.outlineText,{color:C.blue}]}>{copy.back}</Text>
          </Pressable>
        </ScrollView>

        <BottomNav screen={screen} setScreen={setScreen}/>
      </View>
    </ScreenShell>
  );
}

function extractVinaAffinity(stdout:string){
  if(!stdout) return null;

  const match=stdout.match(
    /^\s*1\s+(-?\d+(?:\.\d+)?)/m
  );

  if(!match) return null;

  return Number(match[1]);
}

function Job({
  screen,
  setScreen,
  selectedJobId
}:{
  screen:Screen;
  setScreen:(x:Screen)=>void;
  selectedJobId:string|null;
}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [job,setJob]=useState<any|null>(null);
  const [events,setEvents]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    let mounted=true;
    let timer:any=null;

    async function load(){
      if(!selectedJobId){
        if(mounted){
          setError('Nenhum Job selecionado.');
          setLoading(false);
        }
        return;
      }

      try{
        const token=await AsyncStorage.getItem(
          'labio_access_token'
        );

        const headers:any={};

        if(token){
          headers.Authorization=`Bearer ${token}`;
        }

        const [jobResponse,eventResponse]=await Promise.all([
          labioApiFetch(
            `${LABIO_API}/jobs/${selectedJobId}`,
            {headers}
          ),
          labioApiFetch(
            `${LABIO_API}/jobs/${selectedJobId}/events`,
            {headers}
          )
        ]);

        const jobData=await jobResponse.json();
        const eventData=await eventResponse.json();

        if(!jobResponse.ok){
          throw new Error(
            jobData?.detail ||
            `Job HTTP ${jobResponse.status}`
          );
        }

        if(!eventResponse.ok){
          throw new Error(
            eventData?.detail ||
            `Eventos HTTP ${eventResponse.status}`
          );
        }

        if(mounted){
          setJob(jobData);
          setEvents(
            Array.isArray(eventData)
              ? eventData
              : []
          );
          setError('');
          setLoading(false);
        }

        if(
          jobData.status==='queued' ||
          jobData.status==='running'
        ){
          timer=setTimeout(load,2000);
        }

      }catch(err:any){
        if(mounted){
          setError(
            err?.message ||
            'Não foi possível carregar o Job.'
          );
          setLoading(false);
        }
      }
    }

    load();

    return ()=>{
      mounted=false;

      if(timer){
        clearTimeout(timer);
      }
    };
  },[selectedJobId]);

  if(loading){
    return (
      <ScreenShell>
        <View style={s.flex}>
          <ScrollView contentContainerStyle={s.page}>
            <Header
              back
              onBack={()=>setScreen('jobs')}
              onNotifications={()=>setScreen('notifications')}
            />

            <Card>
              <Txt tone="muted">
                Carregando Job...
              </Txt>
            </Card>
          </ScrollView>

          <BottomNav
            screen={screen}
            setScreen={setScreen}
          />
        </View>
      </ScreenShell>
    );
  }

  if(error || !job){
    return (
      <ScreenShell>
        <View style={s.flex}>
          <ScrollView contentContainerStyle={s.page}>
            <Header
              back
              onBack={()=>setScreen('jobs')}
              onNotifications={()=>setScreen('notifications')}
            />

            <Card>
              <Txt
                style={{
                  color:C.red,
                  fontWeight:'700'
                }}
              >
                {error || 'Job não encontrado.'}
              </Txt>
            </Card>
          </ScrollView>

          <BottomNav
            screen={screen}
            setScreen={setScreen}
          />
        </View>
      </ScreenShell>
    );
  }

  const visual=jobPresentation(job.tool);

  const resultEvent=[...events]
    .reverse()
    .find((ev:any)=>ev.event_type==='result');

  const dockingEvents=events.filter(
    (ev:any)=>
      ev.event_type==='docking_ligand_completed'
  );

  const stdout=
    resultEvent?.data?.stdout || '';

  const statusColor=
    job.status==='failed'
      ? C.red
      : job.status==='running'
        ? C.orange
        : job.status==='completed'
          ? C.green
          : C.teal;

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView contentContainerStyle={s.page}>
          <Header
            back
            onBack={()=>setScreen('jobs')}
            onNotifications={()=>setScreen('notifications')}
          />

          <View style={s.jobHero}>
            <View style={{flex:1}}>
              <View style={s.statusRow}>
                <View
                  style={[
                    s.running,
                    {backgroundColor:T.soft}
                  ]}
                >
                  <Text
                    style={[
                      s.runningText,
                      {color:statusColor}
                    ]}
                  >
                    {jobStatusLabel(job.status).toUpperCase()}
                  </Text>
                </View>

                <View
                  style={[
                    s.greenDot,
                    {backgroundColor:statusColor}
                  ]}
                />
              </View>

              <Txt style={s.jobBig}>
                {visual.title}
              </Txt>

              <Txt
                tone="muted"
                style={s.jobIdBig}
              >
                Job #{job.id.slice(0,8)}
              </Txt>

              <View
                style={[
                  s.tag,
                  {backgroundColor:T.tagBlue}
                ]}
              >
                <Txt style={s.tagText}>
                  {visual.category}
                </Txt>
              </View>
            </View>

            <View
              style={[
                s.jobBigIcon,
                {backgroundColor:T.soft}
              ]}
            >
              <SoftwareJobIcon
                tool={job.tool}
                status={job.status}
                size={48}
              />
            </View>
          </View>

          <Card style={{marginTop:12}}>
            <View style={s.between}>
              <Txt style={s.progressTitle}>
                Progresso
              </Txt>

              <Txt style={s.progressPc}>
                {Math.round(job.progress || 0)}%
              </Txt>
            </View>

            <View
              style={[
                s.track,
                {
                  backgroundColor:
                    dark
                      ? '#24364A'
                      : '#D9F0EB'
                }
              ]}
            >
              <View
                style={[
                  s.fill,
                  {
                    width:
                      `${Math.max(
                        0,
                        Math.min(
                          100,
                          Number(job.progress || 0)
                        )
                      )}%`
                  }
                ]}
              />
            </View>
          </Card>

          <View
            style={[
              s.infoTable,
              {
                backgroundColor:T.surface2
              }
            ]}
          >
            {[
              [
                'flask-outline',
                'Tool',
                job.tool
              ],
              [
                'clock-outline',
                'Recebido em',
                formatJobDate(job.created_at)
              ],
              [
                'play-outline',
                'Iniciado em',
                formatJobDate(job.started_at)
              ],
              [
                'check-circle-outline',
                'Finalizado em',
                formatJobDate(job.completed_at)
              ],
              [
                'trophy-outline',
                'Créditos previstos',
                `+${job.credits_reward || 0}`
              ]
            ].map((x:any,i)=>(
              <View
                style={[
                  s.infoRow,
                  {
                    borderBottomColor:T.border
                  }
                ]}
                key={x[1]}
              >
                <MaterialCommunityIcons
                  name={x[0] as any}
                  size={23}
                  color={C.teal}
                />

                <Txt style={s.infoLabel}>
                  {x[1]}
                </Txt>

                <Txt
                  style={[
                    s.infoValue,
                    i===4 && {
                      color:C.green,
                      fontWeight:'800'
                    }
                  ]}
                >
                  {x[2]}
                </Txt>
              </View>
            ))}
          </View>

          {dockingEvents.length>0 && (
            <Card style={{marginTop:12}}>
              <Txt style={s.section}>
                Resultados de Docking
              </Txt>

              {dockingEvents.map(
                (ev:any,index:number)=>{
                  const affinity=
                    extractVinaAffinity(
                      ev?.data?.stdout || ''
                    );

                  return (
                    <View
                      key={`${ev.id}-${index}`}
                      style={[
                        s.fileRow,
                        {
                          borderTopColor:T.border
                        }
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="molecule"
                        size={30}
                        color={C.teal}
                      />

                      <View style={{flex:1}}>
                        <Txt style={s.fileTitle}>
                          {ev?.data?.name ||
                           `Ligante ${index+1}`}
                        </Txt>

                        <Txt
                          tone="muted"
                          style={s.meta}
                        >
                          Melhor afinidade
                        </Txt>
                      </View>

                      <Txt
                        style={{
                          color:C.green,
                          fontWeight:'800'
                        }}
                      >
                        {affinity!==null
                          ? `${affinity} kcal/mol`
                          : '—'
                        }
                      </Txt>
                    </View>
                  );
                }
              )}
            </Card>
          )}

          {!!stdout && job.tool==='python-scientific' && (
            <Card style={{marginTop:12}}>
              <Txt style={s.section}>
                Saída Python
              </Txt>

              <Txt
                tone="muted"
                style={{
                  fontFamily:
                    Platform.OS==='ios'
                      ? 'Menlo'
                      : 'monospace',
                  fontSize:12,
                  lineHeight:18
                }}
              >
                {stdout}
              </Txt>
            </Card>
          )}

          <Card style={{marginTop:12}}>
            <Txt style={s.section}>
              Eventos
            </Txt>

            {events.length===0 ? (
              <Txt tone="muted">
                Nenhum evento registrado.
              </Txt>
            ) : (
              events
                .slice()
                .reverse()
                .slice(0,15)
                .map((ev:any)=>(
                  <View
                    key={ev.id}
                    style={[
                      s.fileRow,
                      {
                        borderTopColor:T.border
                      }
                    ]}
                  >
                    <View style={{flex:1}}>
                      <Txt style={s.fileTitle}>
                        {ev.message ||
                         ev.event_type}
                      </Txt>

                      <Txt
                        tone="muted"
                        style={s.meta}
                      >
                        {formatJobDate(
                          ev.created_at
                        )}
                      </Txt>
                    </View>
                  </View>
                ))
            )}
          </Card>
        </ScrollView>

        <BottomNav
          screen={screen}
          setScreen={setScreen}
        />
      </View>
    </ScreenShell>
  );
}

function Complete({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme(); const T=themeColors(dark);
  return <ScreenShell><View style={s.flex}><ScrollView contentContainerStyle={s.page}>
    <Header back onBack={()=>setScreen('jobs')} onNotifications={()=>setScreen('notifications')}/>
    <View style={[s.completeHero,{backgroundColor:T.soft}]}><View style={s.checkCircle}><Ionicons name="checkmark" size={48} color="#fff"/></View>
      <Txt style={s.completeTitle}>Job concluído!</Txt><Txt tone="muted" style={s.completeSub}>Parabéns! Você completou mais{'\n'}uma tarefa e ganhou créditos.</Txt>
      <Text style={s.completeCredits}>+18,4</Text><Text style={s.creditLabel}>LABIO Credits</Text></View>
    <Card style={{marginTop:12}}><View style={s.jobRow}><View style={[s.jobIcon,{backgroundColor:T.soft}]}><Logo size={44}/></View><View style={{flex:1}}><Txt style={s.jobTitle}>Docking Molecular</Txt><Txt tone="muted" style={s.meta}>Job #LB-42817</Txt></View><View><Txt style={{color:C.green,fontWeight:'800'}}>✓ Concluído</Txt><Txt style={s.estTime}>00:42:18</Txt></View></View></Card>
    <Card style={{marginTop:12}}><Txt style={s.section}>Resultados</Txt>{[['best_pose.pdb','1,2 MB'],['docking_log.txt','24 KB']].map(x=><View style={[s.fileRow,{borderTopColor:T.border}]} key={x[0]}><MaterialCommunityIcons name="file-document-outline" size={30} color={C.teal}/><View style={{flex:1}}><Txt style={s.fileTitle}>{x[0]}</Txt><Txt tone="muted" style={s.meta}>Arquivo de resultado</Txt></View><Txt tone="muted" style={s.meta}>{x[1]}</Txt><Ionicons name="download-outline" size={25} color={C.teal}/></View>)}</Card>
    <Primary title="COMPARTILHAR RESULTADO" onPress={()=>{}}/><View style={{height:10}}/>
    <Pressable onPress={()=>setScreen('history')} style={[s.outline,{borderColor:C.teal}]}><Text style={s.outlineText}>VER NO HISTÓRICO</Text></Pressable>
  </ScrollView><BottomNav screen={screen} setScreen={setScreen}/></View></ScreenShell>
}

function History({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const T=themeColors(dark);
  const [tab,setTab]=useState<'all'|'completed'|'running'|'failed'>('all');
  const [jobs,setJobs]=useState<LabioJobItem[]>(()=>labioJobsSnapshot || []);
  const [loading,setLoading]=useState(labioJobsSnapshot===null);
  const [error,setError]=useState('');

  useEffect(()=>{
    let mounted=true;

    async function loadHistory(){
      try{
        const token=await AsyncStorage.getItem('labio_access_token');
        if(!token){
          throw new Error('Sessão não encontrada.');
        }
        const response=await labioApiFetch(`${LABIO_API}/me/jobs`,{
          headers:{'Authorization':`Bearer ${token}`}
        });
        const data=await response.json();
        if(!response.ok){
          throw new Error(data?.detail || `Histórico HTTP ${response.status}`);
        }
        if(mounted){
          const nextJobs=Array.isArray(data) ? data : [];
          labioJobsSnapshot=nextJobs;
          setJobs(nextJobs);
          setError('');
        }
      }catch(err:any){
        if(mounted){
          setError(err?.message || 'Não foi possível carregar o Histórico.');
        }
      }finally{
        if(mounted){
          setLoading(false);
        }
      }
    }

    loadHistory();
    const timer=setInterval(loadHistory,12000);
    return ()=>{
      mounted=false;
      clearInterval(timer);
    };
  },[]);

  const filteredJobs=jobs.filter(job=>
    tab==='all' ? true : job.status===tab
  );
  const tabs:[typeof tab,string][]=[
    ['all','Todos'],
    ['completed','Concluídos'],
    ['running','Em execução'],
    ['failed','Falhos']
  ];

  return <ScreenShell><View style={s.flex}><ScrollView contentContainerStyle={s.page}>
    <Header back onBack={()=>setScreen('jobs')} onNotifications={()=>setScreen('notifications')}/><Txt style={s.pageTitle}>Histórico de Jobs</Txt><Txt tone="muted" style={s.pageSub}>Veja todos os jobs que você executou.</Txt>
    <View style={[s.tabs,{backgroundColor:T.tab,borderColor:T.border}]}>{tabs.map(([key,label])=><Pressable key={key} onPress={()=>setTab(key)} style={[s.tab,tab===key&&s.tabOn]}><Text style={[s.tabText,{color:tab===key?C.teal:T.text}]}>{label}</Text></Pressable>)}</View>
    {loading && <Card><Txt tone="muted">Carregando histórico...</Txt></Card>}
    {!!error && <Card><Txt style={{color:C.red,fontWeight:'700'}}>{error}</Txt></Card>}
    {!loading && !error && filteredJobs.length===0 && <Card><Txt tone="muted">Nenhum Job nesta categoria.</Txt></Card>}
    {filteredJobs.map(job=>{
      const visual=jobPresentation(job.tool);
      const statusColor=job.status==='failed'?C.red:job.status==='running'?C.orange:job.status==='completed'?C.green:C.teal;
      const creditsReward=Math.max(
        0,
        Number(job.credits_reward || 0)
      );
      const creditsCompleted=job.status==='completed';
      const creditsFailed=job.status==='failed';
      const creditsColor=creditsFailed
        ? C.red
        : creditsCompleted
          ? C.green
          : C.orange;
      const creditsLabel=creditsFailed
        ? 'NÃO CREDITADOS'
        : creditsCompleted
          ? 'LABIO CREDITS'
          : 'CRÉDITOS PREVISTOS';

      return <Card style={s.historyCard} key={job.id}>
        <View style={[s.jobIcon,{backgroundColor:job.status==='failed'?'#FFE8EA':T.soft}]}>
          <SoftwareJobIcon
            tool={job.tool}
            status={job.status}
            size={40}
          />
        </View>
        <View style={{flex:1}}><Txt style={s.jobTitle}>{visual.title}</Txt><Txt tone="muted" style={s.meta}>Job #{job.id.slice(0,8)}</Txt><Txt tone="muted" style={s.meta}>{formatJobDate(job.created_at)}</Txt><View style={[s.tag,{backgroundColor:T.tagBlue}]}><Txt style={s.tagText}>{visual.category}</Txt></View></View>
        <View style={s.historySummary}>
          <Text style={{fontWeight:'800',color:statusColor}}>
            {jobStatusLabel(job.status)}
          </Text>

          <View
            style={[
              s.historyCredits,
              {
                backgroundColor:
                  creditsFailed
                    ? '#FFE8EA'
                    : creditsCompleted
                      ? dark
                        ? '#123431'
                        : C.mint
                      : dark
                        ? '#3C2C12'
                        : '#FFF4D6'
              }
            ]}
          >
            <MaterialCommunityIcons
              name="database"
              size={15}
              color={creditsColor}
            />

            <Text
              style={[
                s.historyCreditsValue,
                {color:creditsColor}
              ]}
            >
              {creditsCompleted ? '+' : ''}
              {formatLabioCredits(creditsReward)}
            </Text>
          </View>

          <Text
            style={[
              s.historyCreditsLabel,
              {color:creditsColor}
            ]}
          >
            {creditsLabel}
          </Text>

          <Txt tone="muted" style={s.meta}>
            {Math.round(job.progress || 0)}%
          </Txt>
        </View>
      </Card>;
    })}
  </ScrollView><BottomNav screen={screen} setScreen={setScreen}/></View></ScreenShell>
}

function Credits({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [user,setUser]=useState<any|null>(()=>labioCreditsSnapshot?.user || null);
  const [transactions,setTransactions]=useState<any[]>(()=>labioCreditsSnapshot?.transactions || []);
  const [referral,setReferral]=useState<any|null>(()=>labioCreditsSnapshot?.referral || null);
  const [socialRewards,setSocialRewards]=useState<any[]>([]);
  const [socialLoading,setSocialLoading]=useState('');
  const [socialMessage,setSocialMessage]=useState('');
  const [showReferral,setShowReferral]=useState(false);
  const [dailyChallenges,setDailyChallenges]=useState<any|null>(()=>labioCreditsSnapshot?.dailyChallenges || null);
  const [dailyLoading,setDailyLoading]=useState(false);
  const [showDailyChallenges,setShowDailyChallenges]=useState(false);
  const [challengeMessage,setChallengeMessage]=useState('');
  const [submittingChallenge,setSubmittingChallenge]=useState('');
  const [loading,setLoading]=useState(labioCreditsSnapshot===null);
  const [error,setError]=useState('');
  const dailyRequestRef=useRef(0);

  const refreshDailyChallenges=useCallback(async (showSpinner=false)=>{
    const requestId=++dailyRequestRef.current;
    try{
      if(showSpinner) setDailyLoading(true);
      const token=await AsyncStorage.getItem('labio_access_token');
      if(!token) throw new Error('Sessão não encontrada.');
      const response=await labioApiFetch(
        `${LABIO_API}/me/daily-challenges`,
        {headers:{'Authorization':`Bearer ${token}`}}
      );
      const data=await response.json();
      if(!response.ok){
        throw new Error(data?.detail || `Desafios HTTP ${response.status}`);
      }
      if(requestId===dailyRequestRef.current){
        setDailyChallenges(data);
        if(labioCreditsSnapshot) labioCreditsSnapshot={...labioCreditsSnapshot,dailyChallenges:data};
        setChallengeMessage('');
      }
    }catch(err:any){
      if(requestId===dailyRequestRef.current){
        setError(err?.message || 'Não foi possível atualizar o desafio de hoje.');
      }
    }finally{
      if(requestId===dailyRequestRef.current) setDailyLoading(false);
    }
  },[]);

  useEffect(()=>{
    let mounted=true;

    async function loadCredits(){
      try{
        setLoading(true);

        const token=await AsyncStorage.getItem('labio_access_token');

        if(!token){
          throw new Error('Sessão não encontrada.');
        }

        const headers={
          'Authorization':`Bearer ${token}`
        };

        void refreshDailyChallenges(true);

        const [
          accountResponse,
          transactionsResponse,
          referralResponse,
          socialResponse
        ]=await Promise.all([
          labioApiFetch(
            `${LABIO_API}/auth/me`,
            {headers}
          ),
          labioApiFetch(
            `${LABIO_API}/me/credit-transactions`,
            {headers}
          ),
          labioApiFetch(
            `${LABIO_API}/me/referral`,
            {headers}
          ),
          labioApiFetch(
            `${LABIO_API}/me/social-rewards`,
            {headers}
          )
        ]);

        const accountData=
          await accountResponse.json();

        const transactionsData=
          await transactionsResponse.json();

        const referralData=
          await referralResponse.json();

        const socialData=socialResponse.ok
          ? await socialResponse.json()
          : {platforms:[]};

        if(!accountResponse.ok){
          throw new Error(
            accountData?.detail ||
            `Conta HTTP ${accountResponse.status}`
          );
        }

        if(!transactionsResponse.ok){
          throw new Error(
            transactionsData?.detail ||
            `Transactions HTTP ${transactionsResponse.status}`
          );
        }

        if(!referralResponse.ok){
          throw new Error(
            referralData?.detail ||
            `Referral HTTP ${referralResponse.status}`
          );
        }

        await AsyncStorage.setItem(
          'labio_user',
          JSON.stringify(accountData)
        );

        if(mounted){
          labioCreditsSnapshot={
            user:accountData,
            transactions:Array.isArray(transactionsData) ? transactionsData : [],
            referral:referralData,
            dailyChallenges:labioCreditsSnapshot?.dailyChallenges || null
          };
          setUser(accountData);
          setTransactions(
            Array.isArray(transactionsData)
              ? transactionsData
              : []
          );
          setReferral(referralData);
          setSocialRewards(Array.isArray(socialData?.platforms) ? socialData.platforms : []);
          setError('');
        }

      }catch(err:any){
        if(mounted){
          setError(
            err?.message ||
            i18n.t('creditsScreen.loadError')
          );
        }

      }finally{
        if(mounted){
          setLoading(false);
        }
      }
    }

    loadCredits();

    return ()=>{
      mounted=false;
    };
  },[refreshDailyChallenges]);

  useEffect(()=>{
    const refreshIfActive=(state:string)=>{
      if(state==='active') void refreshDailyChallenges(false);
    };
    const subscription=AppState.addEventListener('change',refreshIfActive);
    const refreshAt=Date.parse(String(dailyChallenges?.refresh_at || ''));
    const delay=Number.isFinite(refreshAt)
      ? Math.max(1000,refreshAt-Date.now()+1000)
      : 60*60*1000;
    const timer=setTimeout(()=>void refreshDailyChallenges(false),delay);
    return ()=>{
      subscription.remove();
      clearTimeout(timer);
    };
  },[dailyChallenges?.refresh_at,refreshDailyChallenges]);

  async function inviteFriends(){
    if(!referral?.code){
      setError('Código de convite ainda não disponível.');
      return;
    }

    setShowReferral(true);
    const inviteUrl=referral.invite_url || `https://labio.network/?ref=${referral.code}`;
    try{
      await Share.share({
        message:[
          'Entre para a LABIO.NETWORK e ganhe 100 créditos!',
          inviteUrl,
          `Código: ${referral.code}.`,
          'Baixe o LABIO Mobile e crie sua conta pelo convite.',
          'Quando o aplicativo for ativado, nós dois recebemos 100 LABIO Credits.'
        ].join(' ')
      });
    }catch(err:any){
      setError(err?.message || 'Não foi possível compartilhar o convite.');
    }
  }

  async function followLabioSocial(platform:'instagram'|'facebook',url:string){
    const current=socialRewards.find(item=>item.platform===platform);
    try{
      setSocialLoading(platform);
      setSocialMessage('');
      await Linking.openURL(url);

      if(current?.claimed){
        setSocialMessage(`Você já recebeu os créditos do ${platform==='instagram' ? 'Instagram' : 'Facebook'}.`);
        return;
      }

      const token=await getLabioAccessToken();
      if(!token) throw new Error('Sessão não encontrada.');
      const response=await labioApiFetch(
        `${LABIO_API}/me/social-rewards/${platform}/claim`,
        {method:'POST',headers:{'Authorization':`Bearer ${token}`}}
      );
      const data=await response.json();
      if(!response.ok) throw new Error(data?.detail || 'Não foi possível registrar a recompensa.');

      setSocialRewards(items=>items.map(item=>
        item.platform===platform ? {...item,claimed:true} : item
      ));
      setUser((currentUser:any)=>({...currentUser,credits:data.credits_balance}));
      setSocialMessage(
        data.awarded
          ? `+20 créditos! Obrigado por acompanhar a LABIO.NETWORK no ${platform==='instagram' ? 'Instagram' : 'Facebook'}.`
          : 'Esta recompensa já havia sido recebida.'
      );

      const txResponse=await labioApiFetch(
        `${LABIO_API}/me/credit-transactions`,
        {headers:{'Authorization':`Bearer ${token}`}}
      );
      if(txResponse.ok){
        const txData=await txResponse.json();
        if(Array.isArray(txData)) setTransactions(txData);
      }
    }catch(err:any){
      setSocialMessage(err?.message || 'Não foi possível abrir a rede social.');
    }finally{
      setSocialLoading('');
    }
  }

  async function answerDailyChallenge(challenge:any,answer:string){
    try{
      setSubmittingChallenge(challenge.id);
      setChallengeMessage('');
      const token=await AsyncStorage.getItem('labio_access_token');
      if(!token) throw new Error('Sessão não encontrada.');
      const response=await labioApiFetch(
        `${LABIO_API}/me/daily-challenges/${challenge.id}/complete`,
        {
          method:'POST',
          headers:{
            'Authorization':`Bearer ${token}`,
            'Content-Type':'application/json'
          },
          body:JSON.stringify({answer})
        }
      );
      const data=await response.json();
      if(!response.ok) throw new Error(data?.detail || 'Não foi possível validar a resposta.');
      setDailyChallenges((current:any)=>({
        ...current,
        completed_count:(current?.challenges || []).filter(
          (item:any)=>item.completed || item.id===challenge.id
        ).length,
        challenges:(current?.challenges || []).map((item:any)=>
          item.id===challenge.id ? {...item,completed:true,correct:Boolean(data.correct)} : item
        )
      }));
      setUser((current:any)=>({...current,credits:data.credits_balance}));
      setChallengeMessage(
        data.awarded
          ? `Resposta certa! +${data.reward_credits} créditos.`
          : data.first_attempt
            ? 'Resposta incorreta. A tentativa de hoje foi encerrada sem créditos.'
            : 'Você já utilizou a tentativa de hoje.'
      );
    }catch(err:any){
      setChallengeMessage(err?.message || 'Tente novamente.');
    }finally{
      setSubmittingChallenge('');
    }
  }

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView contentContainerStyle={s.page}>
          <Header
            onMenu={()=>setScreen('menu')}
            onNotifications={()=>setScreen('notifications')}
          />

          <Txt style={s.pageTitle}>
            {i18n.t('creditsScreen.title')}
          </Txt>

          <Txt tone="muted" style={s.pageSub}>
            {i18n.t('creditsScreen.subtitle')}
          </Txt>

          <Card>
            <View style={s.creditMain}>
              <View
                style={[
                  s.coin,
                  {backgroundColor:T.soft}
                ]}
              >
                <MaterialCommunityIcons
                  name="database-outline"
                  size={42}
                  color={C.teal}
                />
              </View>

              <View>
                <Txt tone="muted" style={s.meta}>
                  {i18n.t('creditsScreen.currentBalance')}
                </Txt>

                <Txt style={s.balance}>
                  {loading
                    ? '...'
                    : formatLabioCredits(user?.credits || 0)
                  }
                </Txt>

                <Txt style={s.creditLabel}>
                  LABIO CREDITS
                </Txt>

                {!!user?.email && (
                  <Txt tone="muted" style={s.meta}>
                    {user.email}
                  </Txt>
                )}
              </View>
            </View>
          </Card>

          {!!error && (
            <Card style={{marginTop:12}}>
              <Txt style={{color:C.red,fontWeight:'700'}}>
                {error}
              </Txt>
            </Card>
          )}

          <Card style={{marginTop:12}}>
            <Txt style={s.section}>
              {i18n.t('creditsScreen.howToEarn')}
            </Txt>

            <View style={s.metrics}>
              {[
                {icon:'share-variant-outline',label:i18n.t('creditsScreen.runJobs')},
                {icon:'account-plus-outline',label:i18n.t('creditsScreen.inviteFriends'),onPress:inviteFriends},
                {icon:'calendar-check-outline',label:i18n.t('creditsScreen.dailyChallenges'),onPress:()=>setShowDailyChallenges(value=>{
                  const next=!value;
                  if(next) void refreshDailyChallenges(true);
                  return next;
                })},
                {icon:'star-outline',label:i18n.t('creditsScreen.specialEvents')}
              ].map(x=>(
                <Pressable
                  style={s.metric}
                  key={x.label}
                  onPress={x.onPress}
                  disabled={!x.onPress}
                >
                  <MaterialCommunityIcons
                    name={x.icon as any}
                    size={28}
                    color={C.teal}
                  />
                  <Txt
                    style={[
                      s.metricLabel,
                      {textAlign:'center'}
                    ]}
                  >
                    {x.label}
                  </Txt>
                </Pressable>
              ))}
            </View>

            <View style={[s.socialRewardsBox,{borderTopColor:T.border}]}>
              <View style={{flex:1}}>
                <Txt style={{fontSize:15,fontWeight:'900'}}>Siga nossas redes sociais</Txt>
                <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:3}}>
                  Receba 20 créditos uma única vez em cada rede.
                </Txt>
              </View>

              {[
                {
                  platform:'instagram' as const,
                  label:'Instagram',
                  icon:'instagram',
                  color:'#D946EF',
                  url:'https://www.instagram.com/labio.network?stkn=MXF6MDdxd3M3bWEwdw=='
                },
                {
                  platform:'facebook' as const,
                  label:'Facebook',
                  icon:'facebook',
                  color:'#1877F2',
                  url:'https://www.facebook.com/share/1DULuj7skJ/'
                }
              ].map(item=>{
                const claimed=Boolean(socialRewards.find(value=>value.platform===item.platform)?.claimed);
                const waiting=socialLoading===item.platform;
                return <Pressable
                  key={item.platform}
                  disabled={waiting}
                  onPress={()=>followLabioSocial(item.platform,item.url)}
                  style={[
                    s.socialRewardRow,
                    {
                      borderColor:claimed ? C.green : T.border,
                      backgroundColor:claimed ? (dark?'#12362F':'#E8F7F3') : T.surface2,
                      opacity:waiting ? .6 : 1
                    }
                  ]}
                >
                  <View style={[s.socialRewardIcon,{backgroundColor:`${item.color}18`}]}>
                    <MaterialCommunityIcons name={item.icon as any} size={24} color={item.color}/>
                  </View>
                  <View style={{flex:1}}>
                    <Txt style={{fontSize:14,fontWeight:'900'}}>{item.label}</Txt>
                    <Txt tone="muted" style={{fontSize:11,marginTop:2}}>
                      {claimed ? 'Recompensa recebida' : 'Abrir perfil oficial LABIO'}
                    </Txt>
                  </View>
                  <View style={[s.socialRewardBadge,{backgroundColor:claimed ? C.green : C.teal}]}>
                    <Text style={s.socialRewardBadgeText}>{claimed ? '✓' : '+20'}</Text>
                  </View>
                </Pressable>;
              })}

              {!!socialMessage && (
                <Txt style={{fontSize:12,fontWeight:'800',color:socialMessage.startsWith('+20') ? C.green : T.muted}}>
                  {socialMessage}
                </Txt>
              )}
            </View>

            {showDailyChallenges && (
              <View style={{marginTop:18,gap:12}}>
                <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
                  <Txt style={{fontWeight:'900',fontSize:17}}>Desafios de hoje</Txt>
                  <Txt style={{fontWeight:'800',color:C.teal}}>
                    {dailyChallenges?.completed_count || 0}/{dailyChallenges?.total_count || 1}
                  </Txt>
                </View>
                <Txt tone="muted" style={{fontSize:13,lineHeight:19}}>
                  Complete o desafio de hoje. Uma nova tarefa e sua recompensa ficam disponíveis a cada dia.
                </Txt>
                {dailyLoading && !dailyChallenges && (
                  <Txt tone="muted" style={{fontSize:13}}>Carregando o desafio de hoje...</Txt>
                )}
                {(dailyChallenges?.challenges || []).map((challenge:any)=>{
                  const phaseColor={
                    1:'#7C4DFF',
                    2:'#FF7043',
                    3:'#2196F3'
                  }[Number(challenge.phase)] || C.teal;
                  const phaseSoft={
                    1:dark ? '#261D4A' : '#F0EBFF',
                    2:dark ? '#42251D' : '#FFF0EA',
                    3:dark ? '#153451' : '#EAF5FF'
                  }[Number(challenge.phase)] || T.soft;
                  return (
                  <View
                    key={challenge.id}
                    style={{
                      padding:14,
                      borderWidth:1,
                      borderColor:challenge.completed ? (challenge.correct ? C.green : C.red) : phaseColor,
                      borderRadius:16,
                      backgroundColor:challenge.completed
                        ? (challenge.correct ? (dark ? '#123431' : C.mint) : (dark ? '#3A1D24' : '#FFF0F1'))
                        : phaseSoft,
                      gap:10
                    }}
                  >
                    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
                      <View style={{padding:8,borderRadius:12,backgroundColor:dark ? T.surface : C.white}}>
                        <MaterialCommunityIcons
                          name={challenge.completed ? (challenge.correct ? 'check-circle' : 'close-circle') : challenge.icon as any}
                          size={27}
                          color={challenge.completed ? (challenge.correct ? C.green : C.red) : phaseColor}
                        />
                      </View>
                      <View style={{flex:1}}>
                        <Txt style={{fontWeight:'900'}}>Fase {challenge.phase} • {challenge.title}</Txt>
                        <Txt style={{fontSize:12,fontWeight:'800',color:challenge.completed ? (challenge.correct ? C.green : C.red) : phaseColor}}>
                          {challenge.completed && !challenge.correct ? 'Tentativa encerrada • 0 créditos' : `+${challenge.reward} créditos`}
                        </Txt>
                      </View>
                    </View>
                    <Txt style={{fontSize:14,lineHeight:20}}>{challenge.question}</Txt>
                    {!challenge.completed && (
                      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                        {(challenge.options || []).map((option:string)=>(
                          <Pressable
                            key={option}
                            disabled={!!submittingChallenge}
                            onPress={()=>answerDailyChallenge(challenge,option)}
                            style={{
                              paddingHorizontal:16,
                              paddingVertical:10,
                              borderRadius:12,
                              backgroundColor:phaseColor,
                              opacity:submittingChallenge ? 0.6 : 1
                            }}
                          >
                            <Text style={{color:C.white,fontWeight:'900'}}>{option}</Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                  );
                })}
                {!!challengeMessage && (
                  <Txt style={{color:challengeMessage.includes('certa') ? C.green : C.orange,fontWeight:'800'}}>
                    {challengeMessage}
                  </Txt>
                )}
              </View>
            )}

            {showReferral && !!referral?.code && (
              <View style={{marginTop:18,gap:6}}>
                <Txt style={{fontWeight:'800',color:C.teal}}>
                  Seu código: {referral.code}
                </Txt>
                <Txt style={{fontSize:13,fontWeight:'800'}} selectable>
                  {referral.invite_url || `https://labio.network/?ref=${referral.code}`}
                </Txt>
                <Txt tone="muted" style={{fontSize:13,lineHeight:19}}>
                  Você e seu amigo ganham 100 créditos quando ele criar a conta pelo convite e ativar o LABIO Mobile.
                </Txt>
                <Txt tone="muted" style={{fontSize:12}}>
                  Pendentes: {referral.pending_count || 0} • Recompensados: {referral.rewarded_count || 0}
                </Txt>
              </View>
            )}
          </Card>

          <Card style={{marginTop:12}}>
            <Txt style={s.section}>
              {i18n.t('creditsScreen.transactionHistory')}
            </Txt>

            {transactions.length===0 ? (
              <Txt
                tone="muted"
                style={{
                  fontSize:13,
                  lineHeight:20
                }}
              >
                {i18n.t('creditsScreen.noTransactions')}
              </Txt>
            ) : (
              <View style={{gap:12}}>
                {transactions.map((tx:any)=>{
                  const amount=Number(tx.amount || 0);
                  const isDebit=tx.transaction_type==='job_charge' || amount < 0;
                  const displayedAmount=isDebit ? -Math.abs(amount) : amount;
                  const positive=!isDebit;

                  const tool=
                    tx?.metadata?.tool ||
                    tx?.tool ||
                    null;

                  const isJobTransaction=
                    !!tool && [
                      'task_reward',
                      'job_reward',
                      'job_charge'
                    ].includes(tx.transaction_type);

                  const title=
                    tx.transaction_type === 'daily_challenge_reward'
                      ? 'Desafio diário'
                      : tx.transaction_type === 'social_reward'
                      ? `Rede social • ${tx?.metadata?.platform==='facebook' ? 'Facebook' : 'Instagram'}`
                      : tx.transaction_type === 'referral_reward'
                      ? 'Bônus de indicação'
                      : tx.transaction_type === 'availability_reward'
                      ? i18n.t('creditsScreen.availabilityReward')
                      : tx.transaction_type === 'task_reward'
                        ? (
                          tool === 'fastp'
                            ? i18n.t('jobs.readQc')
                            : tool === 'docking'
                              ? i18n.t('jobs.docking')
                              : i18n.t('creditsScreen.taskReward')
                        )
                        : tx.transaction_type === 'job_reward'
                          ? i18n.t('creditsScreen.jobReward')
                          : tx.transaction_type === 'job_charge'
                            ? i18n.t('creditsScreen.jobCharge')
                            : tx.transaction_type;

                  const description=
                    tx.transaction_type === 'daily_challenge_reward'
                      ? tx.description || 'Recompensa de fase concluída'
                      : tx.transaction_type === 'social_reward'
                      ? tx.description || 'Recompensa por acompanhar a comunidade LABIO'
                      : tx.transaction_type === 'referral_reward'
                      ? '100 créditos por convite qualificado'
                      : tx.transaction_type === 'availability_reward'
                      ? i18n.t('creditsScreen.availabilityRewardDescription')
                      : tx.transaction_type === 'task_reward'
                        ? i18n.t('creditsScreen.taskRewardDescription')
                        : tx.transaction_type === 'job_reward'
                          ? i18n.t('creditsScreen.jobRewardDescription')
                          : tx.transaction_type === 'job_charge'
                            ? i18n.t('creditsScreen.jobChargeDescription')
                            : tx.description || '';

                  return (
                    <View
                      key={tx.id}
                      style={{
                        flexDirection:'row',
                        alignItems:'center',
                        gap:12,
                        paddingVertical:10,
                        borderBottomWidth:1,
                        borderBottomColor:
                          dark
                            ? '#183130'
                            : '#EDF1F0'
                      }}
                    >
                      <View
                        style={[
                          s.jobIcon,
                          {
                            backgroundColor:
                              isJobTransaction
                                ? T.soft
                                : tx.transaction_type === 'daily_challenge_reward'
                                  ? (dark ? '#3A2A12' : '#FFF4D6')
                                  : tx.transaction_type === 'referral_reward'
                                    ? (dark ? '#261D4A' : '#F0EBFF')
                                    : dark
                                      ? '#123431'
                                      : C.mint
                          }
                        ]}
                      >
                        {isJobTransaction ? (
                          <SoftwareJobIcon
                            tool={tool}
                            status="completed"
                            size={40}
                          />
                        ) : (
                          <MaterialCommunityIcons
                            name={
                              tx.transaction_type === 'daily_challenge_reward'
                                ? 'trophy-outline'
                                : tx.transaction_type === 'referral_reward'
                                  ? 'account-multiple-plus-outline'
                                  : tx.transaction_type === 'availability_reward'
                                    ? 'cellphone-check'
                                    : positive
                                      ? 'plus-circle-outline'
                                      : 'minus-circle-outline'
                            }
                            size={30}
                            color={
                              tx.transaction_type === 'daily_challenge_reward'
                                ? C.orange
                                : tx.transaction_type === 'referral_reward'
                                  ? '#7C4DFF'
                                  : positive
                                    ? C.teal
                                    : C.red
                            }
                          />
                        )}
                      </View>

                      <View style={{flex:1}}>
                        <Txt style={s.jobTitle}>
                          {title}
                        </Txt>

                        {!!description && (
                          <Txt
                            tone="muted"
                            style={s.meta}
                          >
                            {description}
                          </Txt>
                        )}

                        <Txt
                          tone="muted"
                          style={s.meta}
                        >
                          {formatJobDate(
                            tx.created_at
                          )}
                        </Txt>
                      </View>

                      <Txt
                        style={{
                          fontSize:17,
                          fontWeight:'800',
                          color:
                            positive
                              ? C.green
                              : C.red
                        }}
                      >
                        {positive ? '+' : ''}
                        {displayedAmount.toFixed(2)}
                      </Txt>
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

        </ScrollView>

        <BottomNav
          screen={screen}
          setScreen={setScreen}
        />
      </View>
    </ScreenShell>
  );
}


function Node({screen,setScreen}:{screen:Screen,setScreen:(x:Screen)=>void}) {
  const {dark}=useTheme();
  const T=themeColors(dark);

  const [node,setNode]=useState<any|null>(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [savedMessage,setSavedMessage]=useState('');
  const [workerPaused,setWorkerPaused]=useState(false);

  const [shareCpu,setShareCpu]=useState(1);
  const [shareMemory,setShareMemory]=useState(0);
  const [shareStorage,setShareStorage]=useState(0);

  async function loadNode(){
    try{
      const token=await getLabioAccessToken();
      const storedNode=await AsyncStorage.getItem('labio_node');

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      if(!storedNode){
        throw new Error(i18n.t('node.nodeIdentityMissing'));
      }

      const localNode=JSON.parse(storedNode);
      setNode(localNode);
      setShareCpu(Number(localNode.share_cpu_threads || 1));
      setShareMemory(Number(localNode.share_memory_mb || 0));
      setShareStorage(Number(localNode.share_storage_mb || 0));
      setLoading(false);

      const response=await labioApiFetch(
        `${LABIO_API}/me/nodes`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Nodes HTTP ${response.status}`
        );
      }

      const current=data.find(
        (x:any)=>x.id===localNode.id
      );

      if(!current){
        throw new Error(
          i18n.t('node.deviceNotLinked')
        );
      }

      setNode(current);

      const pauseValue=
        await AsyncStorage.getItem(
          'labio_worker_paused'
        );

      setWorkerPaused(
        pauseValue === '1'
      );

      setShareCpu(
        Number(current.share_cpu_threads || 1)
      );

      setShareMemory(
        Number(current.share_memory_mb || 0)
      );

      setShareStorage(
        Number(current.share_storage_mb || 0)
      );

      setError('');

    }catch(err:any){
      setError(
        err?.message ||
        i18n.t('node.loadError')
      );

    }finally{
      setLoading(false);
    }
  }

  useEffect(()=>{
    let mounted=true;
    let timer:any=null;

    async function refresh(){
      if(!mounted) return;
      await loadNode();
    }

    refresh();

    timer=setInterval(
      refresh,
      10000
    );

    return ()=>{
      mounted=false;

      if(timer){
        clearInterval(timer);
      }
    };
  },[]);

  async function toggleWorkerPause(){
    const next=!workerPaused;

    await AsyncStorage.setItem(
      'labio_worker_paused',
      next ? '1' : '0'
    );

    setWorkerPaused(next);

    if(next){
      await stopLabioBackground();
    }else{
      await ensureLabioBackgroundStarted();
    }

    console.log(
      '[LABIO WORKER]',
      next
        ? 'novos jobs pausados'
        : 'novos jobs retomados'
    );
  }


  async function savePreferences(){
    if(!node || saving){
      return;
    }

    try{
      setSaving(true);
      setError('');
      setSavedMessage('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/nodes/${node.id}/preferences`,
        {
          method:'PATCH',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify({
            share_cpu_threads:shareCpu,
            share_memory_mb:shareMemory,
            share_storage_mb:shareStorage
          })
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Preferences HTTP ${response.status}`
        );
      }

      setShareCpu(data.share_cpu_threads);
      setShareMemory(data.share_memory_mb);
      setShareStorage(data.share_storage_mb);

      setSavedMessage(
        i18n.t('node.resourcesUpdated')
      );

      await loadNode();

    }catch(err:any){
      setError(
        err?.message ||
        i18n.t('node.saveError')
      );

    }finally{
      setSaving(false);
    }
  }

  const cpuTotal=Math.max(
    1,
    Number(node?.cpu_threads || 1)
  );

  const memoryTotal=Math.max(
    0,
    Number(node?.memory_mb || 0)
  );

  const storageTotal=Math.max(
    0,
    Number(node?.storage_mb || 0)
  );

  const storageUsed=Math.max(
    0,
    Number(node?.storage_used_mb || 0)
  );

  const storageFree=Math.max(
    0,
    storageTotal-storageUsed
  );

  const memoryGb=(
    memoryTotal/1024
  ).toFixed(1);

  const storageGb=(
    storageTotal/1024
  ).toFixed(1);

  const storageFreeGb=(
    storageFree/1024
  ).toFixed(1);

  const sharedMemoryGb=(
    shareMemory/1024
  ).toFixed(1);

  const sharedStorageGb=(
    shareStorage/1024
  ).toFixed(1);

  const Control=({
    title,
    value,
    subtitle,
    onMinus,
    onPlus
  }:{
    title:string;
    value:string;
    subtitle:string;
    onMinus:()=>void;
    onPlus:()=>void;
  })=>(
    <View
      style={{
        paddingVertical:14,
        borderTopWidth:1,
        borderTopColor:T.border
      }}
    >
      <View
        style={{
          flexDirection:'row',
          alignItems:'center',
          justifyContent:'space-between'
        }}
      >
        <View style={{flex:1}}>
          <Txt style={s.fileTitle}>
            {title}
          </Txt>

          <Txt tone="muted" style={s.meta}>
            {subtitle}
          </Txt>
        </View>

        <View
          style={{
            flexDirection:'row',
            alignItems:'center',
            gap:12
          }}
        >
          <Pressable
            onPress={onMinus}
            style={{
              width:38,
              height:38,
              borderRadius:12,
              borderWidth:1,
              borderColor:T.border,
              alignItems:'center',
              justifyContent:'center',
              backgroundColor:T.surface2
            }}
          >
            <Ionicons
              name="remove"
              size={22}
              color={C.teal}
            />
          </Pressable>

          <Txt
            style={{
              minWidth:72,
              textAlign:'center',
              fontWeight:'800',
              fontSize:15
            }}
          >
            {value}
          </Txt>

          <Pressable
            onPress={onPlus}
            style={{
              width:38,
              height:38,
              borderRadius:12,
              borderWidth:1,
              borderColor:T.border,
              alignItems:'center',
              justifyContent:'center',
              backgroundColor:T.surface2
            }}
          >
            <Ionicons
              name="add"
              size={22}
              color={C.teal}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <ScreenShell>
      <View style={s.flex}>
        <ScrollView contentContainerStyle={s.page}>
          <Header
            back
            onBack={()=>setScreen('home')}
            onNotifications={()=>setScreen('notifications')}
          />

          <Txt style={s.pageTitle}>
            {i18n.t('node.title')}
          </Txt>

          <Txt tone="muted" style={s.pageSub}>
            {i18n.t('node.subtitle')}
          </Txt>

          <Card style={s.nodeSmall}>
            <View style={s.ringSmall}>
              <Logo size={60}/>
            </View>

            <View style={{flex:1}}>
              <Txt style={s.tealLabel}>
                {loading
                  ? i18n.t('node.loading')
                  : node?.status==='online'
                    ? `${i18n.t('node.active')}  `
                    : `${i18n.t('node.offline')}  `
                }

                {!loading && node?.status==='online' && (
                  <Txt style={{color:C.green}}>
                    Online
                  </Txt>
                )}
              </Txt>

              <Txt tone="muted" style={s.meta}>
                {node?.name || i18n.t('node.loadingDevice')}
              </Txt>

              {!!node?.current_job_id && (
                <Txt
                  style={[
                    s.meta,
                    {
                      color:C.orange,
                      marginTop:5
                    }
                  ]}
                >
                  {i18n.t('node.executingJob')} {String(node.current_job_id).slice(0,8)}
                </Txt>
              )}
            </View>
          </Card>

          {node && (
            <Pressable
              onPress={toggleWorkerPause}
              style={{
                marginTop:12,
                minHeight:50,
                borderRadius:14,
                borderWidth:1,
                borderColor:workerPaused
                  ? C.teal
                  : C.orange,
                backgroundColor:workerPaused
                  ? C.mint
                  : T.surface,
                flexDirection:'row',
                alignItems:'center',
                justifyContent:'center',
                gap:9,
                paddingHorizontal:16
              }}
            >
              <Ionicons
                name={
                  workerPaused
                    ? 'play-outline'
                    : 'pause-outline'
                }
                size={22}
                color={
                  workerPaused
                    ? C.teal
                    : C.orange
                }
              />

              <Txt
                style={{
                  fontWeight:'800',
                  color:workerPaused
                    ? C.teal
                    : C.orange
                }}
              >
                {workerPaused
                  ? i18n.t(
                      'node.resumeContribution',
                      {defaultValue:'Retomar contribuição'}
                    )
                  : i18n.t(
                      'node.pauseContribution',
                      {defaultValue:'Pausar contribuição'}
                    )
                }
              </Txt>
            </Pressable>
          )}

          {workerPaused && (
            <Txt
              tone="muted"
              style={{
                marginTop:8,
                textAlign:'center',
                fontSize:12
              }}
            >
              {node?.current_job_id
                ? i18n.t(
                    'node.pauseAfterCurrentJob',
                    {
                      defaultValue:
                        'O job atual continuará até terminar. Nenhum novo job será aceito.'
                    }
                  )
                : i18n.t(
                    'node.workerPaused',
                    {
                      defaultValue:
                        'Contribuição pausada. Nenhum novo job será aceito.'
                    }
                  )
              }
            </Txt>
          )}

          {!!error && (
            <Card style={{marginTop:12}}>
              <Txt style={{color:C.red,fontWeight:'700'}}>
                {error}
              </Txt>
            </Card>
          )}

          {node && (
            <>
              <Card style={{marginTop:12}}>
                <Txt style={s.section}>
                  {i18n.t('node.realtimePerformance')}
                </Txt>

                <View style={s.metrics}>
                  <View style={s.metric}>
                    <MaterialCommunityIcons
                      name="cpu-64-bit"
                      size={25}
                      color={C.blue}
                    />
                    <Txt style={s.metricLabel}>
                      CPU
                    </Txt>
                    <Txt style={s.metricValue}>
                      {cpuTotal}
                    </Txt>
                    <Txt tone="muted" style={s.metricSub}>
                      {i18n.t('node.cores')}
                    </Txt>
                  </View>

                  <View style={s.metric}>
                    <MaterialCommunityIcons
                      name="memory"
                      size={25}
                      color={C.purple}
                    />
                    <Txt style={s.metricLabel}>
                      RAM
                    </Txt>
                    <Txt style={s.metricValue}>
                      {memoryGb} GB
                    </Txt>
                    <Txt tone="muted" style={s.metricSub}>
                      {i18n.t('node.total')}
                    </Txt>
                  </View>

                  <View style={s.metric}>
                    <MaterialCommunityIcons
                      name="harddisk"
                      size={25}
                      color={C.orange}
                    />
                    <Txt style={s.metricLabel}>
                      {i18n.t('node.free')}
                    </Txt>
                    <Txt style={s.metricValue}>
                      {storageFreeGb} GB
                    </Txt>
                    <Txt tone="muted" style={s.metricSub}>
                      de {storageGb} GB
                    </Txt>
                  </View>

                  <View style={s.metric}>
                    <MaterialCommunityIcons
                      name="battery"
                      size={25}
                      color={C.green}
                    />
                    <Txt style={s.metricLabel}>
                      {i18n.t('node.battery')}
                    </Txt>
                    <Txt style={s.metricValue}>
                      {node.battery_percent == null
                        ? '--'
                        : `${Math.round(node.battery_percent)}%`
                      }
                    </Txt>
                    <Txt tone="muted" style={s.metricSub}>
                      {i18n.t('node.current')}
                    </Txt>
                  </View>
                </View>

                {!!node.telemetry_at && (
                  <Txt
                    tone="muted"
                    style={[
                      s.meta,
                      {
                        marginTop:14,
                        textAlign:'center'
                      }
                    ]}
                  >
                    {i18n.t('node.telemetryUpdated')}
                  </Txt>
                )}
              </Card>

              <Card style={{marginTop:12}}>
                <Txt style={s.section}>
                  {i18n.t('node.sharedResources')}
                </Txt>

                <Txt
                  tone="muted"
                  style={{
                    fontSize:12,
                    lineHeight:18,
                    marginBottom:4
                  }}
                >
                  {i18n.t('node.sharedResourcesSub')}
                </Txt>

                <Control
                  title="CPU"
                  value={`${shareCpu} / ${cpuTotal}`}
                  subtitle={i18n.t('node.availableCores')}
                  onMinus={()=>{
                    setShareCpu(
                      Math.max(1,shareCpu-1)
                    );
                  }}
                  onPlus={()=>{
                    setShareCpu(
                      Math.min(cpuTotal,shareCpu+1)
                    );
                  }}
                />

                <Control
                  title="RAM"
                  value={`${sharedMemoryGb} GB`}
                  subtitle={`${i18n.t('node.maxAvailable')}: ${memoryGb} GB`}
                  onMinus={()=>{
                    setShareMemory(
                      Math.max(
                        0,
                        shareMemory-256
                      )
                    );
                  }}
                  onPlus={()=>{
                    setShareMemory(
                      Math.min(
                        memoryTotal,
                        shareMemory+256
                      )
                    );
                  }}
                />

                <Control
                  title={i18n.t('node.storage')}
                  value={`${sharedStorageGb} GB`}
                  subtitle={`${i18n.t('node.currentFreeSpace')}: ${storageFreeGb} GB`}
                  onMinus={()=>{
                    setShareStorage(
                      Math.max(
                        0,
                        shareStorage-1024
                      )
                    );
                  }}
                  onPlus={()=>{
                    setShareStorage(
                      Math.min(
                        storageFree,
                        shareStorage+1024
                      )
                    );
                  }}
                />

                <Pressable
                  onPress={savePreferences}
                  style={[
                    s.primary,
                    {
                      marginTop:14,
                      opacity:saving ? .6 : 1
                    }
                  ]}
                >
                  <Text style={s.primaryText}>
                    {saving
                      ? i18n.t('common.saving').toUpperCase()
                      : i18n.t('node.saveResources')
                    }
                  </Text>
                </Pressable>

                {!!savedMessage && (
                  <Txt
                    style={{
                      color:C.green,
                      fontWeight:'700',
                      textAlign:'center',
                      marginTop:10
                    }}
                  >
                    {savedMessage}
                  </Txt>
                )}
              </Card>

              <Card style={{marginTop:12}}>
                <Txt style={s.section}>
                  {i18n.t('node.identity')}
                </Txt>

                <View style={s.switchRow}>
                  <Txt style={s.fileTitle}>
                    Node ID
                  </Txt>

                  <Txt
                    tone="muted"
                    style={[
                      s.meta,
                      {
                        flex:1,
                        textAlign:'right'
                      }
                    ]}
                  >
                    {node.id}
                  </Txt>
                </View>

                <View style={s.switchRow}>
                  <Txt style={s.fileTitle}>
                    {i18n.t('node.architecture')}
                  </Txt>

                  <Txt tone="muted" style={s.meta}>
                    {node.architecture}
                  </Txt>
                </View>

                <View style={s.switchRow}>
                  <Txt style={s.fileTitle}>
                    Status
                  </Txt>

                  <Txt
                    style={{
                      color:
                        node.status==='online'
                          ? C.green
                          : C.red,
                      fontWeight:'800'
                    }}
                  >
                    {node.status}
                  </Txt>
                </View>
              </Card>
            </>
          )}

        </ScrollView>

        <BottomNav
          screen={screen}
          setScreen={setScreen}
        />
      </View>
    </ScreenShell>
  );
}


function Settings({
  screen,
  setScreen,
  onLogout
}:{
  screen:Screen;
  setScreen:(x:Screen)=>void;
  onLogout:()=>void;
}) {
  const {dark}=useTheme(); const T=themeColors(dark);
  const {t,i18n:i18nReact}=useTranslation();

  console.log(
    '[LABIO SETTINGS I18N]',
    'language=',i18nReact.language,
    'title=',t('settings.title'),
    'profile=',t('settings.profile')
  );

  const [notif,setNotif]=useState(true);

  useEffect(()=>{
    let mounted=true;
    labioApiFetch(`${LABIO_API}/me/preferences`)
      .then(async response=>({response,data:await response.json()}))
      .then(({response,data})=>{
        if(response.ok && mounted) setNotif(Boolean(data.notifications_enabled));
      })
      .catch(()=>{});
    return ()=>{mounted=false;};
  },[]);

  async function changeNotifications(enabled:boolean){
    const previous=notif;
    setNotif(enabled);
    try{
      const response=await labioApiFetch(`${LABIO_API}/me/preferences`);
      const current=await response.json();
      if(!response.ok) throw new Error(current?.detail || 'Preferences error');
      const saved=await labioApiFetch(`${LABIO_API}/me/preferences`,{
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...current,notifications_enabled:enabled})
      });
      const data=await saved.json();
      if(!saved.ok) throw new Error(data?.detail || 'Preferences error');
      await configureDailyNotifications(Boolean(data.notifications_enabled),data.language || i18n.language);
    }catch(err:any){
      setNotif(previous);
      Alert.alert(t('settings.notifications'),err?.message || 'Não foi possível salvar a preferência.');
    }
  }

  const account:any[] = [
    ['person-outline',t('settings.profile'),'profile'],
    ['shield-checkmark-outline',t('settings.security'),'security'],
    ['mail-outline',t('settings.email'),'email'],
  ];

  const prefs:any[] = [
    ['cellular-outline',t('settings.dataUsage'),'data'],
    ['battery-half-outline',t('settings.battery'),'battery'],
    ['contrast-outline',t('settings.appearance'),'appearance'],
    ['language-outline',t('settings.language'),'language'],
  ];

  const Row = ({icon,title,target}:{icon:any,title:string,target:Screen}) => (
    <Pressable
      onPress={()=>setScreen(target)}
      style={({pressed})=>[s.settingRow, pressed && {backgroundColor:dark?'#18273A':'#F4FAF9'}]}>
      <Ionicons name={icon} size={21} color={C.teal}/>
      <Txt style={s.settingTitle}>{title}</Txt>
      <Ionicons name="chevron-forward" size={18} color={C.teal}/>
    </Pressable>
  );

  return <ScreenShell><View style={s.flex}>
    <ScrollView contentContainerStyle={s.page}>
      <Header onMenu={()=>setScreen('menu')} onNotifications={()=>setScreen('notifications')}/>
      <Txt style={s.pageTitle}>{t('settings.title')}</Txt>
      <Txt tone="muted" style={s.pageSub}>{t('settings.subtitle')}</Txt>

      <Text style={[s.settingsSection,{color:dark?'#FFFFFF':C.teal}]}>{t('settings.account')}</Text>
      <Card>{account.map(x=><Row key={x[1]} icon={x[0]} title={x[1]} target={x[2]}/>)}</Card>

      <Text style={[s.settingsSection,{color:dark?'#FFFFFF':C.teal}]}>{t('settings.preferences')}</Text>
      <Card>
        <View style={[s.settingRow,{borderTopColor:T.border}]}>
          <Ionicons name="notifications-outline" size={21} color={C.teal}/>
          <Txt style={s.settingTitle}>{t('settings.notifications')}</Txt>
          <Switch
            value={notif}
            onValueChange={changeNotifications}
            trackColor={{true:C.teal,false:'#D8DEE6'}}
            thumbColor="#fff"
          />
        </View>
        {prefs.map(x=><Row key={x[1]} icon={x[0]} title={x[1]} target={x[2]}/>)}
      </Card>

      <Text style={[s.settingsSection,{color:dark?'#FFFFFF':C.teal}]}>{t('settings.legalSection')}</Text>
      <Card>
        <Row icon="document-text-outline" title={t('settings.legalPrivacy')} target="legal"/>
      </Card>

      <Pressable onPress={onLogout} style={[s.danger,dark&&{borderColor:'#D8626C'}]}>
        <Text style={s.dangerText}>{t('settings.logout')}</Text>
      </Pressable>
    </ScrollView>
    <BottomNav screen={screen} setScreen={setScreen}/>
  </View></ScreenShell>
}

function SettingsDetail({
  type,
  setScreen
}:{
  type:'profile'|'security'|'email'|'data'|'battery'|'appearance'|'language',
  setScreen:(x:Screen)=>void
}) {
  const {dark,setDark}=useTheme();
  const T=themeColors(dark);
  const {t}=useTranslation();
  const [wifiOnly,setWifiOnly]=useState(true);
  const [mobileData,setMobileData]=useState(false);
  const [dailyDataLimitMb,setDailyDataLimitMb]=useState(2048);
  const [dataNodeId,setDataNodeId]=useState<string|null>(null);
  const [dataSaving,setDataSaving]=useState(false);
  const [dataMessage,setDataMessage]=useState('');
  const [dataError,setDataError]=useState('');


  const [chargeOnly,setChargeOnly]=useState(true);
  const [lowBatteryPercent,setLowBatteryPercent]=useState(20);

  const [notificationsEnabled,setNotificationsEnabled]=useState(true);
  const [appearance,setAppearance]=useState<'system'|'light'|'dark'>('system');
  const [language,setLanguage]=useState<'pt-BR'|'en'|'es'>('pt-BR');

  const [prefLoading,setPrefLoading]=useState(false);
  const [prefMessage,setPrefMessage]=useState('');
  const [prefError,setPrefError]=useState('');

  const [lowBattery,setLowBattery]=useState(true);
  const [biometric,setBiometric]=useState(true);
  const [sessions,setSessions]=useState<any[]>([]);
  const [authorizedDevices,setAuthorizedDevices]=useState<any[]>([]);

  const [sessionsLoading,setSessionsLoading]=useState(false);
  const [securityError,setSecurityError]=useState('');
  const [securityMessage,setSecurityMessage]=useState('');
  const [currentPassword,setCurrentPassword]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [profileName,setProfileName]=useState('');
  const [profileEmail,setProfileEmail]=useState('');
  const [profileLoading,setProfileLoading]=useState(false);
  const [profileSaving,setProfileSaving]=useState(false);
  const [profileMessage,setProfileMessage]=useState('');
  const [profileError,setProfileError]=useState('');
  const [profilePhotoUrl,setProfilePhotoUrl]=useState('');
  const [profilePhotoUploading,setProfilePhotoUploading]=useState(false);
  const [profileInstitutions,setProfileInstitutions]=useState('');
  const [profileEducation,setProfileEducation]=useState('');
  const [profileBio,setProfileBio]=useState('');
  const [profileLinkedin,setProfileLinkedin]=useState('');
  const [profileLattes,setProfileLattes]=useState('');
  const [profileOrcid,setProfileOrcid]=useState('');
  const [profileTutorialOverall,setProfileTutorialOverall]=useState<any|null>(null);
  const [profileTutorialProgress,setProfileTutorialProgress]=useState<any[]>([]);
  const [profileProjects,setProfileProjects]=useState<any[]>([]);
  const educationLevels=['Ensino médio','Graduação','Especialização','Mestrado','Doutorado','Pós-doutorado','Professor(a) / pesquisador(a)'];

  function resolveProfilePhotoUrl(value:any):string{
    const path=String(value || '').trim();
    if(!path) return '';
    if(/^https?:\/\//i.test(path)) return path;
    return `${LABIO_API}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  function applyResearcherProfile(data:any){
    if(!data) return;
    setProfileName(String(data?.name || ''));
    setProfilePhotoUrl(resolveProfilePhotoUrl(data?.photo_url));
    setProfileInstitutions(Array.isArray(data?.institutions) ? data.institutions.join(', ') : '');
    setProfileEducation(String(data?.education_level || ''));
    setProfileBio(String(data?.bio || ''));
    setProfileLinkedin(String(data?.linkedin_url || ''));
    setProfileLattes(String(data?.lattes_url || ''));
    setProfileOrcid(String(data?.orcid_url || ''));
    setProfileTutorialOverall(data?.tutorial_overall || null);
    setProfileTutorialProgress(Array.isArray(data?.tutorial_progress) ? data.tutorial_progress : []);
    setProfileProjects(Array.isArray(data?.participating_projects) ? data.participating_projects : []);
  }

  async function loadProfile(){
    try{
      setProfileLoading(true);
      setProfileError('');

      const token=await getLabioAccessToken();

      if(!token){
        throw new Error('Sessão não encontrada. Entre novamente na sua conta.');
      }

      const cachedProfile=await AsyncStorage.getItem('labio_researcher_profile');
      if(cachedProfile){
        try{ applyResearcherProfile(JSON.parse(cachedProfile)); }catch{}
      }

      const [response,researcherResponse]=await Promise.all([
        labioApiFetch(`${LABIO_API}/auth/me`,{headers:{'Authorization':`Bearer ${token}`}}),
        labioApiFetch(`${LABIO_API}/profiles/me`,{headers:{'Authorization':`Bearer ${token}`}})
      ]);

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Perfil HTTP ${response.status}`
        );
      }

      setProfileName(String(data?.name || ''));
      setProfileEmail(String(data?.email || ''));
      await AsyncStorage.setItem('labio_user',JSON.stringify(data));

      if(researcherResponse.ok){
        const researcherData=await researcherResponse.json();
        applyResearcherProfile(researcherData);
        setProfileEmail(String(data?.email || ''));
        await AsyncStorage.setItem('labio_researcher_profile',JSON.stringify(researcherData));
      }else{
        const researcherError=await researcherResponse.json().catch(()=>null);
        throw new Error(researcherError?.detail || `Perfil acadêmico HTTP ${researcherResponse.status}`);
      }
    }catch(err:any){
      setProfileError(
        err?.message ||
        'Não foi possível carregar o perfil.'
      );
    }finally{
      setProfileLoading(false);
    }
  }

  async function chooseAndUploadProfilePhoto(){
    try{
      setProfilePhotoUploading(true);
      setProfileError('');
      setProfileMessage('');

      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();

      if(!permission.granted){
        throw new Error(
          'Autorize o acesso às fotos para escolher uma imagem de perfil.'
        );
      }

      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:['images'],
        allowsEditing:true,
        aspect:[1,1],
        shape:'rectangle',
        quality:.65,
        selectionLimit:1
      });

      if(result.canceled){
        return;
      }

      const asset=result.assets[0];

      if(asset.fileSize && asset.fileSize>2*1024*1024){
        throw new Error(
          'A imagem ficou maior que 2 MB. Escolha uma foto menor.'
        );
      }

      const token=await getLabioAccessToken();

      if(!token){
        throw new Error('Sessão não encontrada. Entre novamente na sua conta.');
      }

      const localImageResponse=await nativeFetch(asset.uri);
      const imageBlob=await localImageResponse.blob();

      if(imageBlob.size>2*1024*1024){
        throw new Error(
          'A imagem ficou maior que 2 MB. Escolha uma foto menor.'
        );
      }

      const response=await labioApiFetch(
        `${LABIO_API}/profiles/me/photo`,
        {
          method:'PUT',
          headers:{
            'Authorization':`Bearer ${token}`,
            'Content-Type':asset.mimeType || imageBlob.type || 'image/jpeg'
          },
          body:imageBlob
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Foto HTTP ${response.status}`
        );
      }

      const uploadedPhotoUrl=resolveProfilePhotoUrl(data?.photo_url);
      setProfilePhotoUrl(
        uploadedPhotoUrl
          ? `${uploadedPhotoUrl}${uploadedPhotoUrl.includes('?') ? '&' : '?'}mobile=${Date.now()}`
          : ''
      );
      setProfileMessage('Foto do perfil atualizada com sucesso.');
    }catch(err:any){
      setProfileError(
        err?.message ||
        'Não foi possível enviar a foto.'
      );
    }finally{
      setProfilePhotoUploading(false);
    }
  }

  async function removeProfilePhoto(){
    try{
      setProfilePhotoUploading(true);
      setProfileError('');
      setProfileMessage('');

      const token=await getLabioAccessToken();

      if(!token){
        throw new Error('Sessão não encontrada. Entre novamente na sua conta.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/profiles/me/photo`,
        {
          method:'DELETE',
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Foto HTTP ${response.status}`
        );
      }

      setProfilePhotoUrl('');
      setProfileMessage('Foto do perfil removida.');
    }catch(err:any){
      setProfileError(
        err?.message ||
        'Não foi possível remover a foto.'
      );
    }finally{
      setProfilePhotoUploading(false);
    }
  }

  function confirmRemoveProfilePhoto(){
    Alert.alert(
      'Remover foto do perfil?',
      'A imagem também deixará de aparecer no seu perfil público.',
      [
        {text:'Cancelar',style:'cancel'},
        {text:'REMOVER',style:'destructive',onPress:removeProfilePhoto}
      ]
    );
  }

  async function saveProfile(){
    const normalizedName=profileName.trim();

    if(!normalizedName){
      setProfileError('Informe seu nome.');
      return;
    }

    try{
      setProfileSaving(true);
      setProfileError('');
      setProfileMessage('');

      const token=await getLabioAccessToken();

      if(!token){
        throw new Error('Sessão não encontrada. Entre novamente na sua conta.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/profiles/me`,
        {
          method:'PATCH',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify({
            name:normalizedName,
            institutions:profileInstitutions.split(',').map(value=>value.trim()).filter(Boolean),
            education_level:profileEducation || null,
            bio:profileBio.trim() || null,
            linkedin_url:profileLinkedin.trim() || null,
            lattes_url:profileLattes.trim() || null,
            orcid_url:profileOrcid.trim() || null
          })
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Perfil HTTP ${response.status}`
        );
      }

      applyResearcherProfile(data);
      await AsyncStorage.setItem('labio_researcher_profile',JSON.stringify(data));

      const refreshedResponse=await labioApiFetch(`${LABIO_API}/auth/me`,{headers:{'Authorization':`Bearer ${token}`}});

      const refreshedData=refreshedResponse.ok
        ? await refreshedResponse.json()
        : null;

      const storedUserRaw=await AsyncStorage.getItem('labio_user');
      const storedUser=storedUserRaw
        ? JSON.parse(storedUserRaw)
        : {};

      const updatedUser={
        ...storedUser,
        ...(refreshedData || {}),
        name:refreshedData?.name || data?.name || normalizedName,
        email:refreshedData?.email || data?.email || profileEmail
      };

      setProfileName(updatedUser.name);
      setProfileEmail(updatedUser.email);
      await AsyncStorage.setItem(
        'labio_user',
        JSON.stringify(updatedUser)
      );
      setProfileMessage('Perfil atualizado com sucesso.');
    }catch(err:any){
      setProfileError(
        err?.message ||
        'Não foi possível salvar o perfil.'
      );
    }finally{
      setProfileSaving(false);
    }
  }

  async function deleteAccount(){
    try{
      const response=await labioApiFetch(`${LABIO_API}/me/account`,{method:'DELETE'});
      const data=await response.json();
      if(!response.ok) throw new Error(data?.detail || 'Não foi possível excluir a conta.');
      await AsyncStorage.multiRemove(['labio_access_token','labio_user','labio_node','labio_current_job','labio_researcher_profile']);
      rememberLabioAccessToken(null);
      labioJobsSnapshot=null;
      labioCreditsSnapshot=null;
      try{ await GoogleSignin.signOut(); }catch{}
      setScreen('welcome');
    }catch(err:any){
      setPrefError(err?.message || 'Não foi possível excluir a conta.');
    }
  }

  function confirmDeleteAccount(){
    Alert.alert(
      'Excluir conta permanentemente?',
      'Dispositivos, sessões e dados pessoais associados serão removidos. Salve antes os resultados que deseja conservar.',
      [
        {text:'Cancelar',style:'cancel'},
        {text:'EXCLUIR CONTA',style:'destructive',onPress:deleteAccount}
      ]
    );
  }


  async function loadAuthorizedDevices(){
    try{
      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/auth/devices`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Dispositivos HTTP ${response.status}`
        );
      }

      setAuthorizedDevices(data);

    }catch(err:any){
      setSecurityError(
        err?.message ||
        'Não foi possível carregar os dispositivos.'
      );
    }
  }


  async function loadSecuritySessions(){
    try{
      setSessionsLoading(true);
      setSecurityError('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/auth/sessions`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Sessões HTTP ${response.status}`
        );
      }

      setSessions(data);

    }catch(err:any){
      setSecurityError(
        err?.message ||
        'Não foi possível carregar as sessões.'
      );

    }finally{
      setSessionsLoading(false);
    }
  }

  async function revokeSecuritySession(sessionId:string){
    try{
      setSecurityError('');
      setSecurityMessage('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/auth/sessions/${sessionId}/revoke`,
        {
          method:'POST',
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Revogação HTTP ${response.status}`
        );
      }

      setSecurityMessage(
        'Sessão encerrada com sucesso.'
      );

      await loadSecuritySessions();

    }catch(err:any){
      setSecurityError(
        err?.message ||
        'Não foi possível encerrar a sessão.'
      );
    }
  }

  async function changeSecurityPassword(){
    try{
      setSecurityError('');
      setSecurityMessage('');

      if(!currentPassword){
        throw new Error(
          'Informe a senha atual.'
        );
      }

      if(newPassword.length < 8){
        throw new Error(
          'A nova senha deve ter pelo menos 8 caracteres.'
        );
      }

      if(newPassword !== confirmPassword){
        throw new Error(
          'A confirmação da senha não confere.'
        );
      }

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/auth/change-password`,
        {
          method:'POST',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify({
            current_password:currentPassword,
            new_password:newPassword
          })
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Senha HTTP ${response.status}`
        );
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      setSecurityMessage(
        'Senha alterada com sucesso.'
      );

    }catch(err:any){
      setSecurityError(
        err?.message ||
        'Não foi possível alterar a senha.'
      );
    }
  }

  useEffect(()=>{
    if(type==='security'){
      loadSecuritySessions();
      loadAuthorizedDevices();
    }
  },[type]);

  async function loadDataPreferences(){
    try{
      setDataError('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      const storedNode=await AsyncStorage.getItem(
        'labio_node'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      if(!storedNode){
        throw new Error('Nó deste dispositivo não encontrado.');
      }

      const localNode=JSON.parse(storedNode);

      const response=await labioApiFetch(
        `${LABIO_API}/me/nodes`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Nodes HTTP ${response.status}`
        );
      }

      const current=data.find(
        (x:any)=>x.id===localNode.id
      );

      if(!current){
        throw new Error(
          'Este dispositivo não está vinculado à conta atual.'
        );
      }

      setDataNodeId(current.id);
      setWifiOnly(Boolean(current.wifi_only));
      setMobileData(Boolean(current.allow_mobile_data));
      setDailyDataLimitMb(
        Number(current.daily_data_limit_mb || 0)
      );

    }catch(err:any){
      setDataError(
        err?.message ||
        'Não foi possível carregar o uso de dados.'
      );
    }
  }

  async function saveDataPreferences(){
    try{
      setDataSaving(true);
      setDataError('');
      setDataMessage('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      if(!dataNodeId){
        throw new Error('Nó deste dispositivo não encontrado.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/nodes/${dataNodeId}/data-preferences`,
        {
          method:'PATCH',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify({
            wifi_only:wifiOnly,
            allow_mobile_data:mobileData,
            daily_data_limit_mb:dailyDataLimitMb
          })
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Uso de dados HTTP ${response.status}`
        );
      }

      setWifiOnly(Boolean(data.wifi_only));
      setMobileData(Boolean(data.allow_mobile_data));
      setDailyDataLimitMb(
        Number(data.daily_data_limit_mb || 0)
      );

      setDataMessage(
        'Preferências de uso de dados atualizadas.'
      );

    }catch(err:any){
      setDataError(
        err?.message ||
        'Não foi possível salvar o uso de dados.'
      );

    }finally{
      setDataSaving(false);
    }
  }

  useEffect(()=>{
    if(type==='data'){
      loadDataPreferences();
    }
  },[type]);

  async function loadAccountPreferences(){
    try{
      setPrefError('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const response=await labioApiFetch(
        `${LABIO_API}/me/preferences`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Preferências HTTP ${response.status}`
        );
      }

      setNotificationsEnabled(
        Boolean(data.notifications_enabled)
      );

      setAppearance(
        data.appearance || 'system'
      );

      const loadedLanguage =
        data.language || 'pt-BR';

      setLanguage(
        loadedLanguage
      );

      await i18n.changeLanguage(
        loadedLanguage
      );

      console.log(
        '[LABIO i18n] idioma carregado:',
        i18n.language
      );

      if(data.appearance==='dark'){
        setDark(true);
      }else if(data.appearance==='light'){
        setDark(false);
      }

    }catch(err:any){
      setPrefError(
        err?.message ||
        'Não foi possível carregar as preferências.'
      );
    }
  }

  async function saveAccountPreferences(
    overrides:any={}
  ){
    try{
      setPrefLoading(true);
      setPrefError('');
      setPrefMessage('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      const payload={
        notifications_enabled:
          overrides.notifications_enabled
          ?? notificationsEnabled,

        appearance:
          overrides.appearance
          ?? appearance,

        language:
          overrides.language
          ?? language
      };

      const response=await labioApiFetch(
        `${LABIO_API}/me/preferences`,
        {
          method:'PATCH',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify(payload)
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Preferências HTTP ${response.status}`
        );
      }

      setNotificationsEnabled(
        Boolean(data.notifications_enabled)
      );

      setAppearance(
        data.appearance
      );

      setLanguage(
        data.language
      );

      await i18n.changeLanguage(
        data.language
      );

      console.log(
        '[LABIO i18n] idioma alterado:',
        i18n.language
      );

      if(data.appearance==='dark'){
        setDark(true);
      }else if(data.appearance==='light'){
        setDark(false);
      }

      setPrefMessage(
        'Preferências atualizadas.'
      );

    }catch(err:any){
      setPrefError(
        err?.message ||
        'Não foi possível salvar as preferências.'
      );

    }finally{
      setPrefLoading(false);
    }
  }

  async function loadBatteryPreferences(){
    try{
      setPrefError('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      const storedNode=await AsyncStorage.getItem(
        'labio_node'
      );

      if(!token){
        throw new Error('Sessão não encontrada.');
      }

      if(!storedNode){
        throw new Error('Nó deste dispositivo não encontrado.');
      }

      const localNode=JSON.parse(storedNode);

      const response=await labioApiFetch(
        `${LABIO_API}/me/nodes`,
        {
          headers:{
            'Authorization':`Bearer ${token}`
          }
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Nodes HTTP ${response.status}`
        );
      }

      const current=data.find(
        (x:any)=>x.id===localNode.id
      );

      if(!current){
        throw new Error(
          'Este dispositivo não está vinculado à conta.'
        );
      }

      setChargeOnly(
        Boolean(current.charge_only)
      );

      setLowBattery(
        Boolean(current.pause_low_battery)
      );

      setLowBatteryPercent(
        Number(current.low_battery_percent || 20)
      );

    }catch(err:any){
      setPrefError(
        err?.message ||
        'Não foi possível carregar as preferências de bateria.'
      );
    }
  }

  async function saveBatteryPreferences(){
    try{
      setPrefLoading(true);
      setPrefError('');
      setPrefMessage('');

      const token=await AsyncStorage.getItem(
        'labio_access_token'
      );

      const storedNode=await AsyncStorage.getItem(
        'labio_node'
      );

      if(!token || !storedNode){
        throw new Error(
          'Sessão ou dispositivo não encontrado.'
        );
      }

      const localNode=JSON.parse(storedNode);

      const response=await labioApiFetch(
        `${LABIO_API}/nodes/${localNode.id}/battery-preferences`,
        {
          method:'PATCH',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${token}`
          },
          body:JSON.stringify({
            charge_only:chargeOnly,
            pause_low_battery:lowBattery,
            low_battery_percent:lowBatteryPercent
          })
        }
      );

      const data=await response.json();

      if(!response.ok){
        throw new Error(
          data?.detail ||
          `Bateria HTTP ${response.status}`
        );
      }

      setChargeOnly(
        Boolean(data.charge_only)
      );

      setLowBattery(
        Boolean(data.pause_low_battery)
      );

      setLowBatteryPercent(
        Number(data.low_battery_percent)
      );

      setPrefMessage(
        'Preferências de bateria atualizadas.'
      );

    }catch(err:any){
      setPrefError(
        err?.message ||
        'Não foi possível salvar as preferências de bateria.'
      );

    }finally{
      setPrefLoading(false);
    }
  }

  useEffect(()=>{
    if(type==='profile'){
      loadProfile();
    }

    if(
      type==='appearance' ||
      type==='language'
    ){
      loadAccountPreferences();
    }

    if(type==='battery'){
      loadBatteryPreferences();
    }
  // The local loaders share screen state; reloading is keyed only by section.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[type]);

  const titleMap:any = {
    profile:t('settings.profile'),
    security:t('settings.security'),
    email:t('settings.email'),
    data:t('settings.dataUsage'),
    battery:t('settings.battery'),
    appearance:t('settings.appearance'),
    language:t('settings.language')
  };

  const ToggleRow = ({label,value,onValueChange,sub}:{label:string,value:boolean,onValueChange:(v:boolean)=>void,sub?:string}) => (
    <View style={[s.detailRow,{borderTopColor:T.border}]}>
      <View style={{flex:1}}>
        <Txt style={s.detailLabel}>{label}</Txt>
        {sub ? <Txt tone="muted" style={s.detailSub}>{sub}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{true:C.teal,false:'#D8DEE6'}} thumbColor="#fff"/>
    </View>
  );

  let body: React.ReactNode;

  if(type==='profile'){
    body = <>
      {!!profileError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {profileError}
          </Txt>
        </Card>
      )}

      {!!profileMessage && (
        <Card style={{marginTop:profileError ? 12 : 0}}>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {profileMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:(profileError || profileMessage) ? 12 : 0}}>
        <View style={s.profilePhotoSection}>
          <View
            style={[
              s.profileAvatar,
              {
                backgroundColor:dark ? '#17344E' : '#EAF2FF',
                borderColor:T.border
              }
            ]}
          >
            {profilePhotoUrl ? (
              <Image
                source={{uri:profilePhotoUrl}}
                style={s.profileAvatarImage}
                contentFit="cover"
                transition={180}
                accessibilityLabel="Foto do perfil"
              />
            ) : (
              <Text style={s.profileAvatarInitials}>
                {profileName
                  .trim()
                  .split(/\s+/)
                  .slice(0,2)
                  .map(part=>part.charAt(0).toUpperCase())
                  .join('') || 'LB'}
              </Text>
            )}
          </View>

          <View style={{flex:1}}>
            <Txt style={s.profilePhotoTitle}>Foto do perfil</Txt>
            <Txt tone="muted" style={s.profilePhotoHelp}>
              JPG, PNG ou WebP com até 2 MB. A foto também aparece no perfil público.
            </Txt>

            <View style={s.profilePhotoActions}>
              <Pressable
                disabled={profilePhotoUploading}
                onPress={chooseAndUploadProfilePhoto}
                style={[
                  s.profilePhotoButton,
                  profilePhotoUploading&&{opacity:.55}
                ]}
              >
                <Ionicons name="images-outline" size={17} color="#fff"/>
                <Text style={s.profilePhotoButtonText}>
                  {profilePhotoUploading ? 'ENVIANDO...' : (profilePhotoUrl ? 'TROCAR FOTO' : 'ESCOLHER FOTO')}
                </Text>
              </Pressable>

              {!!profilePhotoUrl && (
                <Pressable
                  disabled={profilePhotoUploading}
                  onPress={confirmRemoveProfilePhoto}
                  style={s.profilePhotoRemove}
                >
                  <Ionicons name="trash-outline" size={16} color={C.red}/>
                  <Text style={s.profilePhotoRemoveText}>REMOVER</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>

        <Text style={s.detailCaption}>NOME</Text>
        <TextInput
          style={[
            s.detailInput,
            {
              backgroundColor:T.input,
              borderColor:T.border,
              color:T.text
            }
          ]}
          value={profileName}
          onChangeText={setProfileName}
          placeholder="Seu nome completo"
          placeholderTextColor={C.muted}
          editable={!profileLoading && !profileSaving}
          autoCapitalize="words"
          maxLength={120}
        />

        <Text style={s.detailCaption}>E-MAIL DA CONTA</Text>
        <TextInput
          style={[
            s.detailInput,
            {
              backgroundColor:dark ? '#13243D' : '#F2F5F8',
              borderColor:T.border,
              color:T.muted
            }
          ]}
          value={profileEmail}
          editable={false}
          selectTextOnFocus={false}
        />

        <Text style={s.detailCaption}>UNIVERSIDADES / INSTITUIÇÕES</Text>
        <TextInput
          style={[s.detailInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]}
          value={profileInstitutions}
          onChangeText={setProfileInstitutions}
          placeholder="Ex.: UDESC, UFSC"
          placeholderTextColor={C.muted}
          editable={!profileLoading && !profileSaving}
          maxLength={500}
        />
        <Txt tone="muted" style={s.profileFieldHelp}>Separe mais de uma instituição por vírgula.</Txt>

        <Text style={s.detailCaption}>GRAU ACADÊMICO</Text>
        <View style={s.profileChoiceWrap}>
          {educationLevels.map(level=>(
            <Pressable
              key={level}
              onPress={()=>setProfileEducation(profileEducation===level ? '' : level)}
              style={[
                s.profileChoice,
                {borderColor:T.border,backgroundColor:profileEducation===level ? C.blue : T.input}
              ]}
            >
              <Text style={[s.profileChoiceText,{color:profileEducation===level ? '#fff' : T.text}]}>{level}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={s.detailCaption}>BIOGRAFIA</Text>
        <TextInput
          style={[s.detailInput,s.profileBioInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]}
          value={profileBio}
          onChangeText={setProfileBio}
          placeholder="Conte sua formação, área de pesquisa e atuação."
          placeholderTextColor={C.muted}
          editable={!profileLoading && !profileSaving}
          multiline
          textAlignVertical="top"
          maxLength={700}
        />
        <Txt tone="muted" style={s.profileFieldHelp}>{profileBio.length}/700 caracteres</Txt>

        <Text style={s.detailCaption}>LINKEDIN</Text>
        <TextInput
          style={[s.detailInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]}
          value={profileLinkedin}
          onChangeText={setProfileLinkedin}
          placeholder="https://www.linkedin.com/in/..."
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          keyboardType="url"
        />

        <Text style={s.detailCaption}>CURRÍCULO LATTES</Text>
        <TextInput
          style={[s.detailInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]}
          value={profileLattes}
          onChangeText={setProfileLattes}
          placeholder="https://lattes.cnpq.br/..."
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          keyboardType="url"
        />

        <Text style={s.detailCaption}>ORCID</Text>
        <TextInput
          style={[s.detailInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]}
          value={profileOrcid}
          onChangeText={setProfileOrcid}
          placeholder="https://orcid.org/..."
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          keyboardType="url"
        />

        <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:10}}>
          Estes são os mesmos dados do perfil público no site LABIO.NETWORK. Ao salvar aqui, o site também é atualizado. O e-mail é alterado na opção “E-mail”.
        </Txt>
      </Card>

      <Card style={{marginTop:12}}>
        <View style={s.profileSectionHeader}>
          <View>
            <Txt style={s.section}>Progresso de aprendizagem</Txt>
            <Txt tone="muted" style={s.profileFieldHelp}>Tutoriais concluídos no site e no aplicativo.</Txt>
          </View>
          <View style={s.profileProgressBadge}>
            <Text style={s.profileProgressValue}>{Number(profileTutorialOverall?.percent || 0)}%</Text>
          </View>
        </View>
        {profileTutorialProgress.map(path=>(
          <View key={path.id} style={s.profileProgressRow}>
            <View style={s.between}>
              <Txt style={s.profileProgressName}>{path.name}</Txt>
              <Txt tone="muted" style={s.profileProgressCount}>{path.completed}/{path.total}</Txt>
            </View>
            <View style={s.profileProgressTrack}>
              <View style={[s.profileProgressFill,{width:`${Math.max(0,Math.min(100,Number(path.percent || 0)))}%`}]}/>
            </View>
          </View>
        ))}
        {!profileTutorialProgress.length && !profileLoading && (
          <Txt tone="muted">Nenhum progresso registrado ainda.</Txt>
        )}
      </Card>

      <Card style={{marginTop:12}}>
        <Txt style={s.section}>Projetos em que participo</Txt>
        {profileProjects.map(project=>(
          <View key={project.id} style={s.profileProjectRow}>
            <View style={s.profileProjectIcon}><Ionicons name="flask-outline" size={18} color={C.blue}/></View>
            <View style={{flex:1}}>
              <Txt style={s.profileProjectTitle}>{project.title}</Txt>
              <Txt tone="muted" style={s.profileFieldHelp}>{[project.research_area,project.institution].filter(Boolean).join(' · ')}</Txt>
            </View>
          </View>
        ))}
        {!profileProjects.length && !profileLoading && (
          <Txt tone="muted">Nenhuma participação pública aprovada até o momento.</Txt>
        )}
      </Card>
      <View style={{marginTop:12}}>
        <Primary
          title={profileSaving ? 'SALVANDO...' : 'SALVAR ALTERAÇÕES'}
          onPress={saveProfile}
          disabled={profileLoading || profileSaving}
        />
      </View>
      <Pressable onPress={confirmDeleteAccount} style={s.danger}>
        <Text style={s.dangerText}>EXCLUIR MINHA CONTA</Text>
      </Pressable>
      <Txt tone="muted" style={{fontSize:12,lineHeight:18,marginTop:8,textAlign:'center'}}>
        Exclusão permanente da conta e dos dados pessoais associados.
      </Txt>
    </>;
  } else if(type==='security'){
    body = <>
      {!!securityError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {securityError}
          </Txt>
        </Card>
      )}

      {!!securityMessage && (
        <Card>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {securityMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:12}}>
        <Txt style={s.section}>
          Alterar senha
        </Txt>

        <Text style={s.detailCaption}>
          SENHA ATUAL
        </Text>

        <TextInput
          style={[
            s.detailInput,
            {
              backgroundColor:T.input,
              borderColor:T.border,
              color:T.text
            }
          ]}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        <Text style={s.detailCaption}>
          NOVA SENHA
        </Text>

        <TextInput
          style={[
            s.detailInput,
            {
              backgroundColor:T.input,
              borderColor:T.border,
              color:T.text
            }
          ]}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        <Text style={s.detailCaption}>
          CONFIRMAR NOVA SENHA
        </Text>

        <TextInput
          style={[
            s.detailInput,
            {
              backgroundColor:T.input,
              borderColor:T.border,
              color:T.text
            }
          ]}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        <View style={{marginTop:12}}>
          <Primary
            title="ALTERAR SENHA"
            onPress={changeSecurityPassword}
          />
        </View>
      </Card>

      <Card style={{marginTop:12}}>
        <Txt style={s.section}>
          Autenticação biométrica
        </Txt>

        <ToggleRow
          label="Usar biometria"
          sub="Proteção local deste dispositivo."
          value={biometric}
          onValueChange={setBiometric}
        />

        <Txt
          tone="muted"
          style={{
            fontSize:12,
            lineHeight:18,
            marginTop:8
          }}
        >
          A validação biométrica nativa será ativada no próximo passo.
        </Txt>
      </Card>

      <Card style={{marginTop:12}}>
        <Txt style={s.section}>
          Sessões ativas
        </Txt>

        {sessionsLoading ? (
          <Txt tone="muted" style={s.meta}>
            Carregando sessões...
          </Txt>
        ) : sessions.length===0 ? (
          <Txt tone="muted" style={s.meta}>
            Nenhuma sessão registrada.
          </Txt>
        ) : (
          sessions.map((session:any)=>(
            <View
              key={session.id}
              style={[
                s.detailRow,
                {
                  borderTopColor:T.border
                }
              ]}
            >
              <View style={{flex:1}}>
                <Txt style={s.detailLabel}>
                  {session.device_name || 'Dispositivo desconhecido'}
                </Txt>

                <Txt tone="muted" style={s.detailSub}>
                  {session.platform || 'plataforma desconhecida'}
                  {session.current ? ' • sessão atual' : ''}
                </Txt>

                <Txt tone="muted" style={s.detailSub}>
                  Última atividade: {
                    new Date(
                      session.last_seen_at
                    ).toLocaleString('pt-BR')
                  }
                </Txt>

                {!session.active && (
                  <Txt
                    style={{
                      color:C.red,
                      fontSize:12,
                      marginTop:3
                    }}
                  >
                    Sessão encerrada
                  </Txt>
                )}
              </View>

              {session.active && !session.current && (
                <Pressable
                  onPress={()=>
                    revokeSecuritySession(session.id)
                  }
                  style={{
                    paddingHorizontal:10,
                    paddingVertical:8,
                    borderRadius:10,
                    borderWidth:1,
                    borderColor:C.red
                  }}
                >
                  <Text
                    style={{
                      color:C.red,
                      fontWeight:'800',
                      fontSize:12
                    }}
                  >
                    ENCERRAR
                  </Text>
                </Pressable>
              )}
            </View>
          ))
        )}
      </Card>

      <Card style={{marginTop:12}}>
        <Txt style={s.section}>
          Dispositivos autorizados
        </Txt>

        <Txt
          tone="muted"
          style={{
            fontSize:12,
            lineHeight:18,
            marginBottom:8
          }}
        >
          Dispositivos vinculados à sua conta LABIO.
        </Txt>

        {authorizedDevices.length===0 ? (
          <Txt tone="muted" style={s.meta}>
            Nenhum dispositivo vinculado.
          </Txt>
        ) : (
          authorizedDevices.map((device:any)=>(
            <View
              key={device.id}
              style={[
                s.detailRow,
                {
                  borderTopColor:T.border
                }
              ]}
            >
              <Ionicons
                name="phone-portrait-outline"
                size={23}
                color={C.teal}
              />

              <View
                style={{
                  flex:1,
                  marginLeft:10
                }}
              >
                <Txt style={s.detailLabel}>
                  {device.name}
                </Txt>

                <Txt tone="muted" style={s.detailSub}>
                  {device.platform} • {device.architecture}
                </Txt>

                <Txt
                  style={{
                    fontSize:12,
                    marginTop:3,
                    fontWeight:'700',
                    color:
                      device.status==='online'
                        ? C.green
                        : C.red
                  }}
                >
                  {device.status==='online'
                    ? 'Online'
                    : 'Offline'
                  }
                </Txt>

                {!!device.current_job_id && (
                  <Txt
                    tone="muted"
                    style={s.detailSub}
                  >
                    Job ativo: {
                      String(device.current_job_id).slice(0,8)
                    }
                  </Txt>
                )}
              </View>
            </View>
          ))
        )}
      </Card>
    </>;
  } else if(type==='email'){
    body = <>
      <Card>
        <Text style={s.detailCaption}>E-MAIL ATUAL</Text>
        <Txt style={s.emailValue}>juan.bioinformatics@gmail.com</Txt>
        <Text style={s.detailCaption}>NOVO E-MAIL</Text>
        <TextInput style={[s.detailInput,{backgroundColor:T.input,borderColor:T.border,color:T.text}]} placeholder="novo@email.com" placeholderTextColor={C.muted}/>
      </Card>
      <View style={{marginTop:12}}><Primary title="ATUALIZAR E-MAIL" onPress={()=>setScreen('settings')}/></View>
    </>;
  } else if(type==='data'){
    body = <>
      {!!dataError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {dataError}
          </Txt>
        </Card>
      )}

      {!!dataMessage && (
        <Card>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {dataMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:12}}>
        <ToggleRow
          label="Usar apenas Wi-Fi"
          sub="Não receber novos Jobs pela rede móvel."
          value={wifiOnly}
          onValueChange={(v)=>{
            setWifiOnly(v);

            if(v){
              setMobileData(false);
            }
          }}
        />

        <ToggleRow
          label="Permitir dados móveis"
          sub="Permite receber Jobs usando a rede móvel."
          value={mobileData}
          onValueChange={(v)=>{
            setMobileData(v);

            if(v){
              setWifiOnly(false);
            }
          }}
        />

        <View
          style={[
            s.detailRow,
            {
              borderTopColor:T.border,
              alignItems:'flex-start'
            }
          ]}
        >
          <View style={{flex:1}}>
            <Txt style={s.detailLabel}>
              Limite diário
            </Txt>

            <Txt tone="muted" style={s.detailSub}>
              Limite máximo diário para uso de dados móveis.
            </Txt>

            <TextInput
              style={[
                s.detailInput,
                {
                  backgroundColor:T.input,
                  borderColor:T.border,
                  color:T.text,
                  marginTop:10
                }
              ]}
              value={String(
                Math.round(
                  (dailyDataLimitMb / 1024) * 10
                ) / 10
              )}
              onChangeText={(value)=>{
                const normalized=value.replace(',','.');

                if(normalized.trim()===''){
                  setDailyDataLimitMb(0);
                  return;
                }

                const gb=Number(normalized);

                if(Number.isNaN(gb)){
                  return;
                }

                setDailyDataLimitMb(
                  Math.max(
                    0,
                    Math.round(gb * 1024)
                  )
                );
              }}
              keyboardType="decimal-pad"
              placeholder="2.0"
              placeholderTextColor={C.muted}
            />

            <Txt
              tone="muted"
              style={{
                fontSize:12,
                marginTop:5
              }}
            >
              {dailyDataLimitMb} MB por dia
            </Txt>
          </View>
        </View>
      </Card>

      <View style={{marginTop:12}}>
        <Primary
          title={
            dataSaving
              ? 'SALVANDO...'
              : 'SALVAR USO DE DADOS'
          }
          onPress={saveDataPreferences}
        />
      </View>
    </>;
  } else if(type==='battery'){
    body = <>
      {!!prefError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {prefError}
          </Txt>
        </Card>
      )}

      {!!prefMessage && (
        <Card>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {prefMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:12}}>
        <ToggleRow
          label="Executar apenas carregando"
          sub="O dispositivo só aceitará novos Jobs quando estiver carregando."
          value={chargeOnly}
          onValueChange={setChargeOnly}
        />

        <ToggleRow
          label="Pausar com bateria baixa"
          sub="Impede novos Jobs quando a bateria estiver abaixo do limite."
          value={lowBattery}
          onValueChange={setLowBattery}
        />

        <View
          style={[
            s.detailRow,
            {
              borderTopColor:T.border,
              alignItems:'flex-start'
            }
          ]}
        >
          <View style={{flex:1}}>
            <Txt style={s.detailLabel}>
              Limite de bateria
            </Txt>

            <Txt tone="muted" style={s.detailSub}>
              Percentual mínimo para receber novos Jobs.
            </Txt>

            <TextInput
              style={[
                s.detailInput,
                {
                  backgroundColor:T.input,
                  borderColor:T.border,
                  color:T.text,
                  marginTop:10
                }
              ]}
              value={String(lowBatteryPercent)}
              onChangeText={(value)=>{
                const n=Number(value);

                if(Number.isNaN(n)){
                  return;
                }

                setLowBatteryPercent(
                  Math.max(
                    1,
                    Math.min(100,n)
                  )
                );
              }}
              keyboardType="number-pad"
            />

            <Txt
              tone="muted"
              style={{
                fontSize:12,
                marginTop:5
              }}
            >
              {lowBatteryPercent}% mínimo
            </Txt>
          </View>
        </View>
      </Card>

      <View style={{marginTop:12}}>
        <Primary
          title={
            prefLoading
              ? 'SALVANDO...'
              : 'SALVAR BATERIA'
          }
          onPress={saveBatteryPreferences}
        />
      </View>
    </>;
  } else if(type==='appearance'){
    body = <>
      {!!prefError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {prefError}
          </Txt>
        </Card>
      )}

      {!!prefMessage && (
        <Card>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {prefMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:12}}>
        {[
          ['system','Seguir sistema'],
          ['light','Tema claro'],
          ['dark','Tema escuro']
        ].map((item:any)=>(
          <Pressable
            key={item[0]}
            onPress={async()=>{
              const next=item[0];

              setAppearance(next);

              if(next==='dark'){
                setDark(true);
              }else if(next==='light'){
                setDark(false);
              }

              await saveAccountPreferences({
                appearance:next
              });
            }}
            style={[
              s.detailRow,
              {
                borderTopColor:T.border
              }
            ]}
          >
            <Txt style={s.detailLabel}>
              {item[1]}
            </Txt>

            {appearance===item[0] && (
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={C.teal}
              />
            )}
          </Pressable>
        ))}
      </Card>
    </>;
  } else {
    body = <>
      {!!prefError && (
        <Card>
          <Txt style={{color:C.red,fontWeight:'700'}}>
            {prefError}
          </Txt>
        </Card>
      )}

      {!!prefMessage && (
        <Card>
          <Txt style={{color:C.green,fontWeight:'700'}}>
            {prefMessage}
          </Txt>
        </Card>
      )}

      <Card style={{marginTop:12}}>
        {[
          ['pt-BR','Português (Brasil)'],
          ['en','English'],
          ['es','Español']
        ].map((item:any)=>(
          <Pressable
            key={item[0]}
            onPress={async()=>{
              const next=item[0];

              setLanguage(next);

              await saveAccountPreferences({
                language:next
              });
            }}
            style={[
              s.detailRow,
              {
                borderTopColor:T.border
              }
            ]}
          >
            <Txt style={s.detailLabel}>
              {item[1]}
            </Txt>

            {language===item[0] && (
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={C.teal}
              />
            )}
          </Pressable>
        ))}
      </Card>
    </>;

  }

  return <ScreenShell>
    <ScrollView contentContainerStyle={s.page}>
      <Header back onBack={()=>setScreen('settings')} onNotifications={()=>setScreen('notifications')}/>
      <Txt style={s.pageTitle}>{titleMap[type]}</Txt>
      <Txt tone="muted" style={s.pageSub}>
        {i18n.language==='en'
          ? 'LABIO Mobile settings.'
          : i18n.language==='es'
            ? 'Configuración de LABIO Mobile.'
            : 'Configurações do LABIO Mobile.'
        }
      </Txt>
      {body}
    </ScrollView>
  </ScreenShell>;
}



async function sendLabioTelemetry(){
  try{
    const storedNode = await AsyncStorage.getItem('labio_node');

    if(!storedNode){
      return;
    }

    const node:LabioNode = JSON.parse(storedNode);

    const batteryLevel = await Battery.getBatteryLevelAsync();

    const totalMemoryBytes = Device.totalMemory || 0;

    const totalDiskBytes = Paths.totalDiskSpace || 0;
    const availableDiskBytes = Paths.availableDiskSpace || 0;

    const memoryMb = Math.round(
      totalMemoryBytes / 1024 / 1024
    );

    const storageMb = Math.round(
      totalDiskBytes / 1024 / 1024
    );

    const availableStorageMb = Math.round(
      availableDiskBytes / 1024 / 1024
    );

    const usedStorageMb = Math.max(
      0,
      storageMb - availableStorageMb
    );

    const batteryPercent =
      batteryLevel >= 0
        ? Math.round(batteryLevel * 100)
        : null;

    const response = await labioApiFetch(
      `${LABIO_API}/nodes/${node.id}/telemetry`,
      {
        method:'POST',
        headers:{
          'Content-Type':'application/json'
        },
        body:JSON.stringify({
          cpu_usage:0,
          memory_used_mb:0,
          storage_used_mb:usedStorageMb,
          battery_percent:batteryPercent,
          memory_mb:memoryMb,
          storage_mb:storageMb,
          cpu_threads:getLabioAvailableProcessors(node.cpu_threads)
        })
      }
    );

    if(!response.ok){
      throw new Error(
        `Telemetry HTTP ${response.status}`
      );
    }

    const telemetry = await response.json();

    console.log(
      '[LABIO telemetry]',
      node.name,
      'RAM',
      telemetry.memory_mb,
      'MB',
      'Storage',
      telemetry.storage_mb,
      'MB',
      'Battery',
      telemetry.battery_percent
    );

  }catch(err:any){
    console.log(
      '[LABIO telemetry error]',
      err?.message || err
    );
  }
}


function AppRouter({
  screen,
  setScreen,
  onLogout,
  selectedJobId,
  setSelectedJobId,
  legalBack,
  deviceLegalAccepted,
  onAcceptDeviceLegal,
  onAuthenticated,
  registrationUser
}:{
  screen:Screen;
  setScreen:(x:Screen)=>void;
  onLogout:()=>void;
  selectedJobId:string|null;
  setSelectedJobId:(id:string|null)=>void;
  legalBack:Screen;
  deviceLegalAccepted:boolean;
  onAcceptDeviceLegal:()=>Promise<void>;
  onAuthenticated:(data:any,isNew:boolean)=>void;
  registrationUser:any;
}) {
  if(screen==='device-consent') return <DeviceConsent onAccept={onAcceptDeviceLegal}/>;
  if(screen==='registration-welcome') return <RegistrationWelcome user={registrationUser} setScreen={setScreen}/>;
  if(screen==='legal') return <LegalHub onBack={()=>setScreen(legalBack)}/>;
  if(screen==='terms') return <LegalScreen kind="terms" onBack={()=>setScreen(legalBack)}/>;
  if(screen==='privacy') return <LegalScreen kind="privacy" onBack={()=>setScreen(legalBack)}/>;
  if(screen==='distributed-consent') return <LegalScreen kind="distributed" onBack={()=>setScreen(legalBack)}/>;
  if(screen==='welcome') return <Welcome setScreen={setScreen}/>;
  if(screen==='login') return <Login setScreen={setScreen} onAuthenticated={onAuthenticated} deviceLegalAccepted={deviceLegalAccepted}/>;
  if(screen==='register') return <Register setScreen={setScreen} onAuthenticated={onAuthenticated} deviceLegalAccepted={deviceLegalAccepted}/>;
  if(screen==='forgot') return <Forgot setScreen={setScreen}/>;
  if(screen==='menu') return <MenuScreen setScreen={setScreen}/>;
  if(screen==='notifications') return <NotificationsScreen setScreen={setScreen}/>;
  if(screen==='home') return <Home screen={screen} setScreen={setScreen}/>;
  if(screen==='jobs') return (
    <Jobs
      screen={screen}
      setScreen={setScreen}
      setSelectedJobId={setSelectedJobId}
    />
  );
  if(screen==='jobs-help') return <JobsHelp screen={screen} setScreen={setScreen}/>;
  if(screen==='job') return (
    <Job
      screen={screen}
      setScreen={setScreen}
      selectedJobId={selectedJobId}
    />
  );
  if(screen==='complete') return <Complete screen={screen} setScreen={setScreen}/>;
  if(screen==='credits') return <Credits screen={screen} setScreen={setScreen}/>;
  if(screen==='history') return <History screen={screen} setScreen={setScreen}/>;
  if(screen==='node') return <Node screen={screen} setScreen={setScreen}/>;

  if(
    screen==='profile' ||
    screen==='security' ||
    screen==='email' ||
    screen==='data' ||
    screen==='battery' ||
    screen==='appearance' ||
    screen==='language'
  ){
    return <SettingsDetail type={screen} setScreen={setScreen}/>;
  }

  return (
    <Settings
      screen={screen}
      setScreen={setScreen}
      onLogout={onLogout}
    />
  );
}

export default function AppHome() {

  useEffect(()=>{
    async function testNativeDocking(){
      if(!isLabioDockingAvailable()){
        console.log(
          '[LABIO NATIVE DOCKING] módulo indisponível nesta build'
        );
        return;
      }

      try{
        const result = await nativeDockingTest();

        console.log(
          '[LABIO NATIVE DOCKING TEST]',
          JSON.stringify(result)
        );

        const cppResult = await cppDockingTest();

        console.log(
          '[LABIO C++ DOCKING TEST]',
          JSON.stringify(cppResult)
        );
      }catch(err:any){
        console.log(
          '[LABIO NATIVE DOCKING ERROR]',
          err?.message || err
        );
      }
    }

    testNativeDocking();
  },[]);

  const [screen,setScreenState]=useState<Screen>('welcome');
  const [legalBack,setLegalBack]=useState<Screen>('welcome');

  const setScreen = (next:Screen) => {
    console.log(
      '[LABIO SCREEN]',
      screen,
      '->',
      next
    );

    if(next==='legal'||next==='terms'||next==='privacy'||next==='distributed-consent'){
      setLegalBack(screen);
    }
    setScreenState(next);
  };
  const [selectedJobId,setSelectedJobId]=useState<string|null>(null);
  const [dark,setDark]=useState(false);
  const [sessionChecked,setSessionChecked]=useState(false);
  const [authUser,setAuthUser]=useState<any|null>(null);
  const [deviceLegalAccepted,setDeviceLegalAccepted]=useState(false);
  const [registrationUser,setRegistrationUser]=useState<any|null>(null);
  const notificationTargetRef=useRef<Screen|null>(null);

  useEffect(()=>{
    const openNotification=(response:any)=>{
      const target=String(response?.notification?.request?.content?.data?.screen || '');
      if(target==='node' || target==='credits' || target==='jobs'){
        notificationTargetRef.current=target;
        setScreenState(target);
      }
    };
    Notifications.getLastNotificationResponseAsync()
      .then(response=>{
        if(response) openNotification(response);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(()=>{});
    const subscription=Notifications.addNotificationResponseReceivedListener(openNotification);
    return ()=>subscription.remove();
  },[]);

  useEffect(()=>{
    if(!authUser?.id || !deviceLegalAccepted) return;
    let active=true;
    async function syncBackgroundService(){
      const [pausedValue,preferencesResponse]=await Promise.all([
        AsyncStorage.getItem('labio_worker_paused'),
        labioApiFetch(`${LABIO_API}/me/preferences`).catch(()=>null)
      ]);
      if(!active) return;
      const paused=pausedValue==='1';
      if(paused) await stopLabioBackground();
      else await ensureLabioBackgroundStarted();
      if(preferencesResponse?.ok){
        const preferences=await preferencesResponse.json();
        if(active){
          await configureDailyNotifications(
            Boolean(preferences.notifications_enabled),
            preferences.language || i18n.language
          );
        }
      }
    }
    syncBackgroundService().catch(err=>console.log('[LABIO BACKGROUND]',err?.message||err));
    return ()=>{active=false;};
  },[authUser?.id,deviceLegalAccepted]);

  useEffect(()=>{
    console.log(
      '[LABIO SCREEN RENDER]',
      screen
    );
  },[screen]);

  useEffect(()=>{
    let mounted=true;

    async function restoreSession(){
      try{
        const accepted=(await AsyncStorage.getItem(DEVICE_LEGAL_KEY))==='1';
        if(mounted) setDeviceLegalAccepted(accepted);
        const token = await AsyncStorage.getItem('labio_access_token');
        rememberLabioAccessToken(token);

        if(!token){
          if(mounted){
            if(!accepted) setScreen('device-consent');
            setSessionChecked(true);
          }
          return;
        }

        const response = await labioApiFetch(
          `${LABIO_API}/auth/me`,
          {
            headers:{
              'Authorization':`Bearer ${token}`
            }
          }
        );

        if(!response.ok){
          await AsyncStorage.removeItem('labio_access_token');
          await AsyncStorage.removeItem('labio_user');
          await AsyncStorage.removeItem('labio_researcher_profile');
          rememberLabioAccessToken(null);
          labioJobsSnapshot=null;
          labioCreditsSnapshot=null;

          if(mounted){
            setAuthUser(null);
            setScreen('login');
            setSessionChecked(true);
          }

          return;
        }

        const user = await response.json();

        await AsyncStorage.setItem(
          'labio_user',
          JSON.stringify(user)
        );

        if(mounted){
          setAuthUser(user);
          setScreen(notificationTargetRef.current || (accepted?'home':'device-consent'));
          setSessionChecked(true);

          console.log(
            '[LABIO AUTH] sessão restaurada:',
            user.email
          );
        }

      }catch(err:any){
        console.log(
          '[LABIO AUTH] erro ao restaurar sessão:',
          err?.message || err
        );

        if(mounted){
          setSessionChecked(true);
        }
      }
    }

    restoreSession();

    return ()=>{
      mounted=false;
    };
  // Session restoration runs once; navigation is deliberately not a trigger.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  async function acceptDeviceLegal(){
    await AsyncStorage.setItem(DEVICE_LEGAL_KEY,'1');
    setDeviceLegalAccepted(true);
    setScreen(authUser?'home':'welcome');
  }

  function handleAuthenticated(data:any,isNew:boolean){
    setAuthUser(data.user);
    if(isNew){
      setRegistrationUser(data.user);
      setScreen('registration-welcome');
    }else{
      setScreen('home');
    }
  }

  useEffect(()=>{
    let mounted=true;
    let heartbeatTimer:any=null;
    let claimTimer:any=null;
    let telemetryTimer:any=null;
    let backgroundSubscription:{remove:()=>void}|null=null;
    let appStateSubscription:{remove:()=>void}|null=null;
    let claiming=false;

    async function getStoredNode():Promise<LabioNode|null>{
      try{
        const stored = await AsyncStorage.getItem('labio_node');

        if(!stored){
          return null;
        }

        return JSON.parse(stored);

      }catch(err){
        console.log('[LABIO node storage error]', err);
        return null;
      }
    }

    async function heartbeatGlobal(){
      try{
        const node = await getStoredNode();

        if(!node){
          return;
        }

        const response = await labioApiFetch(
          `${LABIO_API}/nodes/${node.id}/heartbeat`,
          {
            method:'POST',
            headers:{
              'Content-Type':'application/json',
              'Authorization':`Bearer ${await AsyncStorage.getItem('labio_access_token')}`
            },
            body:JSON.stringify({
              capabilities:MOBILE_CAPABILITIES
            })
          }
        );

        if(response.status===404){
          await AsyncStorage.removeItem('labio_node');
          await recoverStoredNode();
          return;
        }

        if(!response.ok){
          throw new Error(`Heartbeat HTTP ${response.status}`);
        }

        const updated:LabioNode = await response.json();

        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify(updated)
        );

      }catch(err:any){
        console.log(
          '[LABIO heartbeat error]',
          err?.message || err
        );
      }
    }


    async function executeMobileBasicJob(job:any){
      if(job.tool !== 'mobile-basic'){
        console.log(
          '[LABIO MOBILE] tool não suportada:',
          job.tool
        );
        return;
      }

      const iterations = Math.max(
        100000,
        Math.min(
          20000000,
          Number(
            job?.input_data?.iterations ||
            5000000
          )
        )
      );

      console.log(
        '[LABIO MOBILE EXECUTOR] iniciando',
        job.id,
        'iterations',
        iterations
      );

      async function sendProgress(progress:number){
        const response = await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{
              'Content-Type':'application/json'
            },
            body:JSON.stringify({
              progress
            })
          }
        );

        if(!response.ok){
          const body = await response.text();
          throw new Error(
            `Progress HTTP ${response.status}: ${body}`
          );
        }
      }

      await sendProgress(1);

      let accumulator = 0;

      const chunks = 20;
      const chunkSize = Math.ceil(
        iterations / chunks
      );

      const startedAt = Date.now();

      for(let chunk=0; chunk<chunks; chunk++){
        const start = chunk * chunkSize;
        const end = Math.min(
          iterations,
          start + chunkSize
        );

        for(let i=start; i<end; i++){
          accumulator += Math.sqrt(
            (i % 1000) + 1
          );
        }

        const progress = Math.min(
          95,
          Math.round(
            ((chunk + 1) / chunks) * 95
          )
        );

        await sendProgress(progress);

        // Entrega o controle ao event loop entre blocos.
        await new Promise(
          resolve=>setTimeout(resolve,0)
        );
      }

      const elapsedMs = Date.now() - startedAt;

      const result = {
        operation:'sqrt-accumulator',
        iterations,
        accumulator,
        elapsed_ms:elapsedMs
      };

      const completeResponse = await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{
            'Content-Type':'application/json'
          },
          body:JSON.stringify({
            stdout:[
              'LABIO Mobile executor',
              `operation: sqrt-accumulator`,
              `iterations: ${iterations}`,
              `elapsed_ms: ${elapsedMs}`,
              `result: ${accumulator}`
            ].join('\n'),
            stderr:'',
            result
          })
        }
      );

      if(!completeResponse.ok){
        const body = await completeResponse.text();

        throw new Error(
          `Complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      const completed =
        await completeResponse.json();

      await AsyncStorage.removeItem(
        'labio_current_job'
      );

      const storedNode =
        await getStoredNode();

      if(storedNode){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({
            ...storedNode,
            current_job_id:null
          })
        );
      }

      console.log(
        '[LABIO MOBILE EXECUTOR] concluído',
        completed
      );
    }


    async function executeFastpJob(job:any){
      if(job.tool !== 'fastp'){
        throw new Error(
          `Executor fastp recebeu tool inválida: ${job.tool}`
        );
      }

      if(!isLabioFastpAvailable()){
        throw new Error(
          'Módulo nativo LabioFastp não está disponível'
        );
      }

      const inputData =
        job?.input_data || {};

      const input1Content =
        String(
          inputData.input1_content ||
          ''
        );

      const input2Content =
        inputData.input2_content != null
          ? String(inputData.input2_content)
          : '';

      if(!input1Content.trim()){
        throw new Error(
          'FASTP requer input_data.input1_content com FASTQ real'
        );
      }

      const storedNode =
        await getStoredNode();

      const threads = resolveJobThreads(
        storedNode,
        [
          inputData.threads,
          job?.parameters?.threads,
          job?.resources?.threads
        ],
        2
      );

      console.log(
        '[LABIO FASTP EXECUTOR] iniciando',
        job.id,
        `threads=${threads}`
      );

      async function sendProgress(progress:number){
        const normalizedProgress = Math.max(
          0,
          Math.min(
            100,
            Math.round(progress)
          )
        );

        const response = await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{
              'Content-Type':'application/json'
            },
            body:JSON.stringify({
              progress:normalizedProgress
            })
          }
        );

        if(!response.ok){
          const body =
            await response.text();

          throw new Error(
            `fastp progress HTTP ${response.status}: ${body}`
          );
        }
      }

      const safeJobId =
        String(job.id)
          .replace(/[^a-zA-Z0-9_-]/g,'_');

      const input1File =
        new File(
          Paths.cache,
          `labio_${safeJobId}_R1.fastq`
        );

      const input2File =
        new File(
          Paths.cache,
          `labio_${safeJobId}_R2.fastq`
        );

      const output1File =
        new File(
          Paths.cache,
          `labio_${safeJobId}_R1.fastp.fastq`
        );

      const output2File =
        new File(
          Paths.cache,
          `labio_${safeJobId}_R2.fastp.fastq`
        );

      const jsonFile =
        new File(
          Paths.cache,
          `labio_${safeJobId}_fastp.json`
        );

      const htmlFile =
        new File(
          Paths.cache,
          `labio_${safeJobId}_fastp.html`
        );

      const recreate = (
        file:File,
        content?:string
      ) => {
        if(file.exists){
          file.delete();
        }

        file.create();

        if(content !== undefined){
          file.write(content);
        }
      };

      recreate(
        input1File,
        input1Content
      );

      const paired =
        Boolean(
          input2Content.trim()
        );

      if(paired){
        recreate(
          input2File,
          input2Content
        );
      }

      for(const file of [
        output1File,
        output2File,
        jsonFile,
        htmlFile
      ]){
        if(file.exists){
          file.delete();
        }
      }

      const nativePath = (uri:string) =>
        decodeURIComponent(
          uri.replace(
            /^file:\/\//,
            ''
          )
        );

      await sendProgress(1);

      const startedAt =
        Date.now();

      const estimateKey =
        `labio_fastp_estimate_ms_v1_${paired ? 'pe' : 'se'}_${threads}`;

      const storedEstimateRaw =
        await AsyncStorage.getItem(
          estimateKey
        );

      const storedEstimate =
        Number(
          storedEstimateRaw || 0
        );

      const estimatedMs =
        Number.isFinite(storedEstimate) &&
        storedEstimate > 500
          ? storedEstimate
          : 15000;

      let lastProgress=1;
      let progressSending=false;

      const progressTimer =
        setInterval(
          async ()=>{
            if(progressSending){
              return;
            }

            const elapsed =
              Date.now() - startedAt;

            /*
             * Progresso temporal estimado.
             * Nunca chega a 100% antes do fastp terminar.
             */
            const fraction =
              Math.min(
                1,
                elapsed / estimatedMs
              );

            const nextProgress =
              Math.min(
                94,
                Math.max(
                  lastProgress + 1,
                  Math.round(
                    1 + fraction * 93
                  )
                )
              );

            if(nextProgress <= lastProgress){
              return;
            }

            progressSending=true;

            try{
              await sendProgress(
                nextProgress
              );

              lastProgress=
                nextProgress;

              console.log(
                '[LABIO FASTP PROGRESS]',
                `${lastProgress}%`,
                `elapsed=${Math.round(elapsed / 1000)}s`,
                `estimate=${Math.round(estimatedMs / 1000)}s`
              );

            }catch(err:any){
              /*
               * Falha visual de progresso não cancela
               * processamento científico já iniciado.
               */
              console.warn(
                '[LABIO FASTP PROGRESS] falha ao atualizar',
                err?.message || err
              );

            }finally{
              progressSending=false;
            }
          },
          500
        );

      let fastp:any;

      try{
        fastp =
          await runFastpTask({
            input1:nativePath(
              input1File.uri
            ),
            input2:paired
              ? nativePath(input2File.uri)
              : undefined,
            output1:nativePath(
              output1File.uri
            ),
            output2:paired
              ? nativePath(output2File.uri)
              : undefined,
            json:nativePath(
              jsonFile.uri
            ),
            html:nativePath(
              htmlFile.uri
            ),
            threads
          });

      }finally{
        clearInterval(
          progressTimer
        );
      }

      if(!fastp?.ok){
        throw new Error(
          fastp?.error ||
          'fastp não concluiu o processamento'
        );
      }

      await sendProgress(95);

      if(!jsonFile.exists){
        throw new Error(
          'fastp terminou sem gerar relatório JSON'
        );
      }

      if(!output1File.exists){
        throw new Error(
          'fastp terminou sem gerar FASTQ de saída'
        );
      }

      const reportText =
        await jsonFile.text();

      let report:any = null;

      try{
        report =
          JSON.parse(reportText);
      }catch{
        report = {
          raw:reportText
        };
      }

      const output1Text =
        await output1File.text();

      const output2Text =
        paired && output2File.exists
          ? await output2File.text()
          : null;

      const elapsedMs =
        Date.now() - startedAt;

      const learnedEstimate =
        storedEstimate > 500
          ? Math.round(
              storedEstimate * 0.70 +
              elapsedMs * 0.30
            )
          : Math.round(
              elapsedMs
            );

      await AsyncStorage.setItem(
        estimateKey,
        String(
          Math.max(
            500,
            learnedEstimate
          )
        )
      );

      console.log(
        '[LABIO FASTP ESTIMATE]',
        `real=${Math.round(elapsedMs / 1000)}s`,
        `nova_estimativa=${Math.round(learnedEstimate / 1000)}s`
      );

      await sendProgress(100);

      const result = {
        engine:'fastp',
        paired,
        threads,
        architecture:fastp.architecture,
        device:fastp.device,
        elapsed_ms:elapsedMs,
        report,
        output1:output1Text,
        output2:output2Text
      };

      const completeResponse =
        await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/complete`,
          {
            method:'POST',
            headers:{
              'Content-Type':'application/json'
            },
            body:JSON.stringify({
              stdout:[
                'LABIO Mobile Read QC executor',
                'engine: fastp',
                `paired: ${paired}`,
                `threads: ${threads}`,
                `elapsed_ms: ${elapsedMs}`,
                'FASTQ processado pelo fastp nativo ARM64'
              ].join('\n'),
              stderr:'',
              result
            })
          }
        );

      if(!completeResponse.ok){
        const body =
          await completeResponse.text();

        throw new Error(
          `fastp complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      const completed =
        await completeResponse.json();

      await AsyncStorage.removeItem(
        'labio_current_job'
      );

      const nodeAfter =
        await getStoredNode();

      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({
            ...nodeAfter,
            current_job_id:null
          })
        );
      }

      console.log(
        '[LABIO FASTP EXECUTOR] concluído',
        completed
      );
    }


    async function executeBlastJob(job:any){
      if(!isBlastTool(job.tool)){
        throw new Error(`Executor BLASTN recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioBlastAvailable()){
        throw new Error('Módulo nativo LabioBlast não está disponível');
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const queryContent=String(
        inputData.query_content ?? inputData.queryContent ?? ''
      );
      if(!queryContent.trim()){
        throw new Error(
          'BLASTN requer input_data.query_content com sequência FASTA'
        );
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [
          parameters.threads,
          job?.resources?.threads,
          inputData.threads
        ]
      );
      const database=String(parameters.database ?? inputData.database ?? 'tinydb');
      const program=blastProgram(job.tool);
      const defaultTask=program==='blastn'
        ? (['megablast','dc-megablast','blastn-short'].includes(String(job.tool).toLowerCase())
            ? String(job.tool).toLowerCase()
            : 'blastn-short')
        : program==='blastp' && String(job.tool).toLowerCase()==='blastp-short'
          ? 'blastp-short'
          : '';
      const task=String(parameters.task ?? inputData.task ?? defaultTask);
      const outfmt=String(
        parameters.outfmt ?? inputData.outfmt ??
        '6 qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore'
      );
      const evalue=Number(parameters.evalue ?? inputData.evalue ?? 1000);

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({...current,id:job.id,tool:job.tool,status,progress})
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(0,Math.min(100,Math.round(progress)));
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );
        if(!response.ok){
          const body=await response.text();
          throw new Error(`BLASTN progress HTTP ${response.status}: ${body}`);
        }
        await persistCurrentJob('running',normalizedProgress);
      }

      console.log('[LABIO BLAST EXECUTOR] iniciando',job.id,`threads=${threads}`);
      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94){
          return;
        }
        progressSending=true;
        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn(
            '[LABIO BLAST PROGRESS] falha ao atualizar',
            err?.message || err
          );
        }finally{
          progressSending=false;
        }
      },500);

      let blast:any;
      try{
        blast=await runBlastTask({
          program,queryContent,database,task,outfmt,evalue,threads
        });
      }finally{
        clearInterval(progressTimer);
      }

      if(!blast?.ok){
        throw new Error(
          blast?.error || blast?.stderr ||
          'BLASTN não concluiu o processamento'
        );
      }

      await sendProgress(100);
      const elapsedMs=Number(blast.elapsedMs ?? Date.now()-startedAt);
      const result={
        engine:blast.engine ?? program,
        database:blast.database ?? database,
        task:blast.task ?? task,
        threads:blast.threads ?? threads,
        architecture:blast.architecture,
        device:blast.device,
        exit_code:blast.exitCode,
        elapsed_ms:elapsedMs,
        output:blast.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:blast.stdout || '',
            stderr:blast.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        const body=await completeResponse.text();
        throw new Error(`BLASTN complete HTTP ${completeResponse.status}: ${body}`);
      }
      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');

      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO BLAST EXECUTOR] concluído',job.id);
    }


    async function executeMmseqsJob(job:any){
      if(!isMmseqsTool(job.tool)){
        throw new Error(
          `Executor MMseqs2 recebeu tool inválida: ${job.tool}`
        );
      }

      if(!isLabioMmseqsAvailable()){
        throw new Error(
          'Módulo nativo LabioMmseqs não está disponível'
        );
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const queryContent=String(
        inputData.query_content ?? inputData.queryContent ?? ''
      );
      const targetContent=String(
        inputData.target_content ??
        inputData.targetContent ??
        inputData.database_content ??
        inputData.reference_content ??
        ''
      );

      if(!queryContent.trim()){
        throw new Error(
          'MMseqs2 requer input_data.query_content com FASTA real'
        );
      }

      if(!targetContent.trim()){
        throw new Error(
          'MMseqs2 requer input_data.target_content com FASTA real'
        );
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [
          parameters.threads,
          job?.resources?.threads,
          inputData.threads
        ]
      );
      const searchType=Number(parameters.search_type ?? 3);
      const sensitivity=Number(parameters.sensitivity ?? 1);
      const kmerLength=Number(parameters.kmer_length ?? 8);
      const maxSeqs=Number(parameters.max_seqs ?? 50);
      const splitMemoryLimit=String(
        parameters.split_memory_limit ?? '512M'
      );
      const mask=Boolean(parameters.mask ?? false);
      const minUngappedScore=Number(
        parameters.min_ungapped_score ?? 1
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({
            ...current,
            id:job.id,
            tool:job.tool,
            status,
            progress,
            threads
          })
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(
          0,
          Math.min(100,Math.round(progress))
        );
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );

        if(!response.ok){
          const body=await response.text();
          throw new Error(
            `MMseqs2 progress HTTP ${response.status}: ${body}`
          );
        }

        await persistCurrentJob('running',normalizedProgress);
      }

      console.log(
        '[LABIO MMSEQS EXECUTOR] iniciando',
        job.id,
        `threads=${threads}`
      );

      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94){
          return;
        }

        progressSending=true;

        try{
          lastProgress=Math.min(94,lastProgress+2);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn(
            '[LABIO MMSEQS PROGRESS] falha ao atualizar',
            err?.message || err
          );
        }finally{
          progressSending=false;
        }
      },750);

      let mmseqs:any;

      try{
        mmseqs=await runMmseqsEasySearchTask({
          queryContent,
          targetContent,
          threads,
          searchType,
          sensitivity,
          kmerLength,
          maxSeqs,
          splitMemoryLimit,
          mask,
          minUngappedScore
        });
      }finally{
        clearInterval(progressTimer);
      }

      if(!mmseqs?.ok){
        throw new Error(
          mmseqs?.error ||
          mmseqs?.stderr ||
          'MMseqs2 não concluiu o processamento'
        );
      }

      await sendProgress(100);
      const elapsedMs=Number(
        mmseqs.elapsedMs ?? Date.now()-startedAt
      );
      const result={
        engine:mmseqs.engine || 'mmseqs2',
        workflow:'easy-search',
        threads:mmseqs.threads ?? threads,
        search_type:mmseqs.searchType ?? searchType,
        sensitivity,
        kmer_length:kmerLength,
        architecture:mmseqs.architecture,
        device:mmseqs.device,
        exit_code:mmseqs.exitCode,
        elapsed_ms:elapsedMs,
        output:mmseqs.stdout || ''
      };

      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:mmseqs.stdout || '',
            stderr:mmseqs.stderr || '',
            result
          })
        }
      );

      if(!completeResponse.ok){
        const body=await completeResponse.text();
        throw new Error(
          `MMseqs2 complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');

      const nodeAfter=await getStoredNode();

      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }

      console.log('[LABIO MMSEQS EXECUTOR] concluído',job.id);
    }


    async function executeBedtoolsJob(job:any){
      if(!isBedtoolsTool(job.tool)){
        throw new Error(`Executor BEDTools recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioBedtoolsAvailable()){
        throw new Error('Módulo nativo LabioBedtools não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputA=String(inputData.input_a ?? inputData.bed_a ?? inputData.input_content ?? '');
      const inputB=String(inputData.input_b ?? inputData.bed_b ?? '');
      const operation=String(parameters.operation ?? inputData.operation ?? 'intersect')
        .trim().toLowerCase() as any;
      if(!inputA.trim()) throw new Error('BEDTools requer input_a com BED real');
      if(!new Set(['intersect','coverage','closest','merge','sort']).has(operation)){
        throw new Error(`Operação BEDTools não suportada no mobile: ${operation}`);
      }
      if(new Set(['intersect','coverage','closest']).has(operation) && !inputB.trim()){
        throw new Error(`BEDTools ${operation} requer input_b`);
      }
      const progressResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/progress`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:1})}
      );
      if(!progressResponse.ok) throw new Error(`BEDTools progress HTTP ${progressResponse.status}`);
      const startedAt=Date.now();
      const bedtools=await runBedtoolsTask({inputA,inputB,operation});
      if(!bedtools?.ok){
        throw new Error(bedtools?.error || bedtools?.stderr || 'BEDTools não concluiu o processamento');
      }
      const result={
        engine:bedtools.engine || 'bedtools',version:bedtools.version || '2.31.1',
        operation:bedtools.operation || operation,architecture:bedtools.architecture,
        device:bedtools.device,exit_code:bedtools.exitCode,
        elapsed_ms:Number(bedtools.elapsedMs ?? Date.now()-startedAt),output:bedtools.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          stdout:bedtools.stdout || '',stderr:bedtools.stderr || '',result
        })}
      );
      if(!completeResponse.ok){
        throw new Error(`BEDTools complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
      }
      console.log('[LABIO BEDTOOLS EXECUTOR] concluído',job.id);
    }


    async function executeBcftoolsJob(job:any){
      if(!isBcftoolsTool(job.tool)){
        throw new Error(`Executor BCFtools recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioBcftoolsAvailable()){
        throw new Error('Módulo nativo LabioBcftools não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ?? inputData.vcf_content ?? inputData.variants_content ?? ''
      );
      if(!inputContent.trim()){
        throw new Error('BCFtools requer input_content com VCF real');
      }
      const operation=String(
        parameters.operation ?? inputData.operation ?? 'stats'
      ).trim().toLowerCase() as any;
      if(!new Set(['view','stats','query']).has(operation)){
        throw new Error(`Operação BCFtools não suportada no mobile: ${operation}`);
      }
      const progressResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/progress`,
        {
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({progress:1})
        }
      );
      if(!progressResponse.ok){
        throw new Error(`BCFtools progress HTTP ${progressResponse.status}`);
      }
      const startedAt=Date.now();
      const bcftools=await runBcftoolsTask({inputContent,operation});
      if(!bcftools?.ok){
        throw new Error(
          bcftools?.error || bcftools?.stderr || 'BCFtools não concluiu o processamento'
        );
      }
      const result={
        engine:bcftools.engine || 'bcftools',
        version:bcftools.version || '1.22',
        operation:bcftools.operation || operation,
        architecture:bcftools.architecture,
        device:bcftools.device,
        exit_code:bcftools.exitCode,
        elapsed_ms:Number(bcftools.elapsedMs ?? Date.now()-startedAt),
        output:bcftools.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:bcftools.stdout || '',stderr:bcftools.stderr || '',result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(
          `BCFtools complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`
        );
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO BCFTOOLS EXECUTOR] concluído',job.id);
    }


    async function executeSamtoolsJob(job:any){
      if(!isSamtoolsTool(job.tool)){
        throw new Error(`Executor SAMtools recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioSamtoolsAvailable()){
        throw new Error('Módulo nativo LabioSamtools não está disponível');
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ?? inputData.sam_content ?? inputData.alignment_content ?? ''
      );
      if(!inputContent.trim()){
        throw new Error('SAMtools requer input_content com alinhamento SAM real');
      }
      const operation=String(
        parameters.operation ?? inputData.operation ?? 'flagstat'
      ).trim().toLowerCase() as any;
      if(!new Set(['view','flagstat','stats','depth']).has(operation)){
        throw new Error(`Operação SAMtools não suportada no mobile: ${operation}`);
      }
      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [parameters.threads,job?.resources?.threads,inputData.threads]
      );

      async function update(progress:number,status='running'){
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress})
          }
        );
        if(!response.ok){
          throw new Error(`SAMtools progress HTTP ${response.status}: ${await response.text()}`);
        }
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({id:job.id,tool:job.tool,status,progress,threads})
        );
      }

      await update(1);
      const startedAt=Date.now();
      const samtools=await runSamtoolsTask({inputContent,operation,threads});
      if(!samtools?.ok){
        throw new Error(
          samtools?.error || samtools?.stderr || 'SAMtools não concluiu o processamento'
        );
      }
      await update(100,'completed');
      const result={
        engine:samtools.engine || 'samtools',
        version:samtools.version || '1.22.1',
        operation:samtools.operation || operation,
        threads:samtools.threads ?? threads,
        architecture:samtools.architecture,
        device:samtools.device,
        exit_code:samtools.exitCode,
        elapsed_ms:Number(samtools.elapsedMs ?? Date.now()-startedAt),
        output:samtools.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:samtools.stdout || '',
            stderr:samtools.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(
          `SAMtools complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`
        );
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO SAMTOOLS EXECUTOR] concluído',job.id);
    }


    async function executeMinimap2Job(job:any){
      if(!isMinimap2Tool(job.tool)){
        throw new Error(
          `Executor minimap2 recebeu tool inválida: ${job.tool}`
        );
      }

      if(!isLabioMinimap2Available()){
        throw new Error(
          'Módulo nativo LabioMinimap2 não está disponível'
        );
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const referenceContent=String(
        inputData.reference_content ??
        inputData.reference_fasta ??
        inputData.reference ??
        ''
      );
      const queryContent=String(
        inputData.query_content ??
        inputData.reads_content ??
        inputData.query_fasta ??
        inputData.reads ??
        ''
      );

      if(!referenceContent.trim() || !queryContent.trim()){
        throw new Error(
          'minimap2 requer reference_content e query_content com sequências reais'
        );
      }

      const preset=String(
        parameters.preset ?? inputData.preset ?? 'map-ont'
      ).trim().toLowerCase() as any;
      const supportedPresets=new Set([
        'map-ont','map-hifi','map-pb','sr','splice','splice:hq',
        'asm5','asm10','asm20'
      ]);
      if(!supportedPresets.has(preset)){
        throw new Error(`Preset minimap2 não suportado no mobile: ${preset}`);
      }

      const outputFormat=String(
        parameters.output_format ?? inputData.output_format ?? 'paf'
      ).trim().toLowerCase() as 'paf'|'sam';
      if(outputFormat!=='paf' && outputFormat!=='sam'){
        throw new Error('Formato minimap2 deve ser paf ou sam');
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [parameters.threads,job?.resources?.threads,inputData.threads]
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({...current,id:job.id,tool:job.tool,status,progress,threads})
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(0,Math.min(100,Math.round(progress)));
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );
        if(!response.ok){
          throw new Error(
            `minimap2 progress HTTP ${response.status}: ${await response.text()}`
          );
        }
        await persistCurrentJob('running',normalizedProgress);
      }

      console.log(
        '[LABIO MINIMAP2 EXECUTOR] iniciando',
        job.id,
        `preset=${preset}`,
        `threads=${threads}`
      );
      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94) return;
        progressSending=true;
        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn('[LABIO MINIMAP2 PROGRESS]',err?.message || err);
        }finally{
          progressSending=false;
        }
      },900);

      let minimap:any;
      try{
        minimap=await runMinimap2Task({
          referenceContent,
          queryContent,
          preset,
          outputFormat,
          threads
        });
      }finally{
        clearInterval(progressTimer);
      }

      if(!minimap?.ok){
        throw new Error(
          minimap?.error || minimap?.stderr ||
          'minimap2 não concluiu o mapeamento'
        );
      }

      await sendProgress(100);
      const elapsedMs=Number(minimap.elapsedMs ?? Date.now()-startedAt);
      const result={
        engine:minimap.engine || 'minimap2',
        version:minimap.version || '2.31',
        preset:minimap.preset || preset,
        output_format:minimap.outputFormat || outputFormat,
        threads:minimap.threads ?? threads,
        architecture:minimap.architecture,
        device:minimap.device,
        exit_code:minimap.exitCode,
        elapsed_ms:elapsedMs,
        output:minimap.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:minimap.stdout || '',
            stderr:minimap.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(
          `minimap2 complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`
        );
      }
      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO MINIMAP2 EXECUTOR] concluído',job.id);
    }


    async function executeSeqKitJob(job:any){
      if(!isSeqKitTool(job.tool)){
        throw new Error(`Executor SeqKit recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioSeqKitAvailable()){
        throw new Error('Módulo nativo LabioSeqKit não está disponível');
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ?? inputData.sequence_content ??
        inputData.sequences_content ?? inputData.fasta_content ??
        inputData.fastq_content ?? ''
      );
      if(!inputContent.trim()){
        throw new Error('SeqKit requer conteúdo FASTA ou FASTQ real');
      }
      const operation=String(parameters.operation ?? inputData.operation ?? 'stats').toLowerCase();
      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [parameters.threads,job?.resources?.threads,inputData.threads]
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({...current,id:job.id,tool:job.tool,status,progress,threads})
        );
      }
      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(0,Math.min(100,Math.round(progress)));
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:normalizedProgress})}
        );
        if(!response.ok){
          throw new Error(`SeqKit progress HTTP ${response.status}: ${await response.text()}`);
        }
        await persistCurrentJob('running',normalizedProgress);
      }

      await sendProgress(2);
      const startedAt=Date.now();
      const seqkit=await runSeqKitTask({
        inputContent,
        operation:operation as any,
        options:{
          minLength:Number(parameters.min_length ?? inputData.min_length) || undefined,
          maxLength:Number(parameters.max_length ?? inputData.max_length) || undefined,
          reverse:Boolean(parameters.reverse ?? inputData.reverse),
          complement:Boolean(parameters.complement ?? inputData.complement),
          removeGaps:Boolean(parameters.remove_gaps ?? inputData.remove_gaps),
          pattern:String(parameters.pattern ?? inputData.pattern ?? '') || undefined,
          geneticCode:Number(parameters.genetic_code ?? inputData.genetic_code) || undefined
        },
        threads
      });
      if(!seqkit?.ok){
        throw new Error(seqkit?.error || seqkit?.stderr || 'SeqKit não concluiu a operação');
      }
      await sendProgress(100);
      const result={
        engine:seqkit.engine || 'seqkit',version:seqkit.version || '2.13.0',
        operation,threads:seqkit.threads ?? threads,architecture:seqkit.architecture,
        device:seqkit.device,exit_code:seqkit.exitCode,
        elapsed_ms:Number(seqkit.elapsedMs ?? Date.now()-startedAt),output:seqkit.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          stdout:seqkit.stdout || '',stderr:seqkit.stderr || '',result
        })}
      );
      if(!completeResponse.ok){
        throw new Error(`SeqKit complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
      }
      console.log('[LABIO SEQKIT EXECUTOR] concluído',job.id);
    }

    async function executeFeatureCountsJob(job:any){
      if(!isFeatureCountsTool(job.tool)){
        throw new Error(`Executor featureCounts recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioFeatureCountsAvailable()){
        throw new Error('Módulo nativo LabioFeatureCounts não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const alignmentContent=String(
        inputData.alignment_content ?? inputData.sam_content ?? inputData.input_content ?? ''
      );
      const annotationContent=String(
        inputData.annotation_content ?? inputData.gtf_content ?? inputData.gff_content ?? ''
      );
      if(!alignmentContent.trim()) throw new Error('featureCounts requer alinhamentos em formato SAM');
      if(!annotationContent.trim()) throw new Error('featureCounts requer anotação em formato GTF ou GFF');
      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(storedNode,[
        parameters.threads,job?.resources?.threads,inputData.threads
      ]);
      const progressResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/progress`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:2})}
      );
      if(!progressResponse.ok) throw new Error(`featureCounts progress HTTP ${progressResponse.status}`);

      const startedAt=Date.now();
      const featureCounts=await runFeatureCountsTask({
        alignmentContent,annotationContent,threads,
        pairedEnd:Boolean(parameters.paired_end ?? inputData.paired_end),
        featureType:String(parameters.feature_type ?? inputData.feature_type ?? 'exon'),
        attributeType:String(parameters.attribute_type ?? inputData.attribute_type ?? 'gene_id')
      });
      if(!featureCounts?.ok){
        throw new Error(featureCounts?.error || featureCounts?.stderr || 'featureCounts não concluiu a quantificação');
      }
      const result={
        engine:featureCounts.engine || 'featureCounts',version:featureCounts.version || '2.0.6',
        threads:featureCounts.threads ?? threads,architecture:featureCounts.architecture,
        device:featureCounts.device,exit_code:featureCounts.exitCode,
        elapsed_ms:Number(featureCounts.elapsedMs ?? Date.now()-startedAt),
        counts:featureCounts.stdout || '',summary:featureCounts.summary || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          stdout:featureCounts.stdout || '',stderr:featureCounts.stderr || '',result
        })}
      );
      if(!completeResponse.ok){
        throw new Error(`featureCounts complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
      }
      console.log('[LABIO FEATURECOUNTS EXECUTOR] concluído',job.id);
    }

    async function executeIqTreeJob(job:any){
      if(!isIqTreeTool(job.tool)){
        throw new Error(`Executor IQ-TREE2 recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioIqTreeAvailable()){
        throw new Error('Módulo nativo LabioIqTree não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const alignmentContent=String(
        inputData.alignment_content ?? inputData.fasta_content ?? inputData.input_content ?? ''
      );
      if(!alignmentContent.trim()) throw new Error('IQ-TREE2 requer um alinhamento FASTA');
      const dataType=String(parameters.data_type ?? inputData.data_type ?? 'dna').toLowerCase() as 'dna'|'protein';
      const defaultModel=dataType==='protein' ? 'LG+G' : 'GTR+G';
      const model=String(parameters.model ?? inputData.model ?? defaultModel).toUpperCase() as any;
      const storedNode=await getStoredNode();
      const threads=Math.min(2,resolveJobThreads(storedNode,[
        parameters.threads,job?.resources?.threads,inputData.threads
      ]));
      const progressResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/progress`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:2})}
      );
      if(!progressResponse.ok) throw new Error(`IQ-TREE2 progress HTTP ${progressResponse.status}`);

      const startedAt=Date.now();
      const iqtree=await runIqTreeTask({alignmentContent,threads,dataType,model});
      if(!iqtree?.ok){
        throw new Error(iqtree?.error || iqtree?.stderr || 'IQ-TREE2 não concluiu a inferência');
      }
      const result={
        engine:iqtree.engine || 'iqtree2',version:iqtree.version || '2.4.0',
        model:iqtree.model || model,threads:iqtree.threads ?? threads,
        sequence_count:iqtree.sequenceCount,architecture:iqtree.architecture,
        device:iqtree.device,exit_code:iqtree.exitCode,
        elapsed_ms:Number(iqtree.elapsedMs ?? Date.now()-startedAt),
        tree:iqtree.tree || '',report:iqtree.report || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          stdout:iqtree.tree || '',stderr:iqtree.stderr || '',result
        })}
      );
      if(!completeResponse.ok){
        throw new Error(`IQ-TREE2 complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
      }
      console.log('[LABIO IQTREE EXECUTOR] concluído',job.id);
    }

    async function executeClustaloJob(job:any){
      if(!isClustaloTool(job.tool)){
        throw new Error(`Executor Clustal Omega recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioClustaloAvailable()){
        throw new Error('Módulo nativo LabioClustalo não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ?? inputData.sequence_content ??
        inputData.sequences_content ?? inputData.fasta_content ?? ''
      );
      if(!inputContent.trim()){
        throw new Error('Clustal Omega requer input_data.input_content com FASTA real');
      }
      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [parameters.threads,job?.resources?.threads,inputData.threads]
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({...current,id:job.id,tool:job.tool,status,progress,threads})
        );
      }
      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(0,Math.min(100,Math.round(progress)));
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:normalizedProgress})}
        );
        if(!response.ok){
          throw new Error(`Clustal Omega progress HTTP ${response.status}: ${await response.text()}`);
        }
        await persistCurrentJob('running',normalizedProgress);
      }

      console.log('[LABIO CLUSTALO EXECUTOR] iniciando',job.id,`threads=${threads}`);
      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94) return;
        progressSending=true;
        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn('[LABIO CLUSTALO PROGRESS]',err?.message || err);
        }finally{
          progressSending=false;
        }
      },700);

      let clustalo:any;
      try{
        clustalo=await runClustaloTask({inputContent,threads});
      }finally{
        clearInterval(progressTimer);
      }
      if(!clustalo?.ok){
        throw new Error(clustalo?.error || clustalo?.stderr || 'Clustal Omega não concluiu o alinhamento');
      }
      await sendProgress(100);
      const elapsedMs=Number(clustalo.elapsedMs ?? Date.now()-startedAt);
      const result={
        engine:clustalo.engine || 'clustalo',
        version:clustalo.version || '1.2.4',
        threads:clustalo.threads ?? threads,
        sequence_count:clustalo.sequenceCount,
        architecture:clustalo.architecture,
        device:clustalo.device,
        exit_code:clustalo.exitCode,
        elapsed_ms:elapsedMs,
        output:clustalo.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          stdout:clustalo.stdout || '',stderr:clustalo.stderr || '',result
        })}
      );
      if(!completeResponse.ok){
        throw new Error(`Clustal Omega complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
      }
      console.log('[LABIO CLUSTALO EXECUTOR] concluído',job.id);
    }


    async function executeMuscleJob(job:any){
      if(!isMuscleTool(job.tool)){
        throw new Error(`Executor MUSCLE recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioMuscleAvailable()){
        throw new Error('Módulo nativo LabioMuscle não está disponível');
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ??
        inputData.sequence_content ??
        inputData.sequences_content ??
        inputData.fasta_content ??
        ''
      );
      if(!inputContent.trim()){
        throw new Error('MUSCLE requer input_data.input_content com FASTA real');
      }

      const requestedMode=String(
        parameters.mode ?? parameters.strategy ?? 'align'
      ).trim().toLowerCase();
      if(requestedMode!=='align' && requestedMode!=='super5'){
        throw new Error(`Modo MUSCLE não suportado no mobile: ${requestedMode}`);
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [parameters.threads,job?.resources?.threads,inputData.threads]
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};
        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({...current,id:job.id,tool:job.tool,status,progress,threads})
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(0,Math.min(100,Math.round(progress)));
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );
        if(!response.ok){
          throw new Error(`MUSCLE progress HTTP ${response.status}: ${await response.text()}`);
        }
        await persistCurrentJob('running',normalizedProgress);
      }

      console.log('[LABIO MUSCLE EXECUTOR] iniciando',job.id,`mode=${requestedMode}`,`threads=${threads}`);
      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94) return;
        progressSending=true;
        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn('[LABIO MUSCLE PROGRESS]',err?.message || err);
        }finally{
          progressSending=false;
        }
      },700);

      let muscle:any;
      try{
        muscle=await runMuscleTask({
          inputContent,
          threads,
          mode:requestedMode as 'align'|'super5'
        });
      }finally{
        clearInterval(progressTimer);
      }
      if(!muscle?.ok){
        throw new Error(muscle?.error || muscle?.stderr || 'MUSCLE não concluiu o alinhamento');
      }

      await sendProgress(100);
      const elapsedMs=Number(muscle.elapsedMs ?? Date.now()-startedAt);
      const result={
        engine:muscle.engine || 'muscle',
        version:muscle.version || '5.3',
        mode:muscle.mode || requestedMode,
        threads:muscle.threads ?? threads,
        sequence_count:muscle.sequenceCount,
        architecture:muscle.architecture,
        device:muscle.device,
        exit_code:muscle.exitCode,
        elapsed_ms:elapsedMs,
        output:muscle.stdout || ''
      };
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:muscle.stdout || '',
            stderr:muscle.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(`MUSCLE complete HTTP ${completeResponse.status}: ${await completeResponse.text()}`);
      }
      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO MUSCLE EXECUTOR] concluído',job.id);
    }


    async function executeMafftJob(job:any){
      if(!isMafftTool(job.tool)){
        throw new Error(
          `Executor MAFFT recebeu tool inválida: ${job.tool}`
        );
      }

      if(!isLabioMafftAvailable()){
        throw new Error(
          'Módulo nativo LabioMafft não está disponível'
        );
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ??
        inputData.sequence_content ??
        inputData.sequences_content ??
        inputData.fasta_content ??
        ''
      );

      if(!inputContent.trim()){
        throw new Error(
          'MAFFT requer input_data.input_content com FASTA real'
        );
      }

      const requestedStrategy=String(
        parameters.strategy ?? 'fft-ns-2'
      ).trim().toLowerCase();
      const acceptedStrategies=new Set([
        'auto',
        'fft-ns-2',
        'fftns2'
      ]);

      if(!acceptedStrategies.has(requestedStrategy)){
        throw new Error(
          `Estratégia MAFFT não suportada no mobile: ${requestedStrategy}`
        );
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [
          parameters.threads,
          job?.resources?.threads,
          inputData.threads
        ]
      );

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};

        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({
            ...current,
            id:job.id,
            tool:job.tool,
            status,
            progress,
            threads
          })
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(
          0,
          Math.min(100,Math.round(progress))
        );
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );

        if(!response.ok){
          const body=await response.text();
          throw new Error(
            `MAFFT progress HTTP ${response.status}: ${body}`
          );
        }

        await persistCurrentJob('running',normalizedProgress);
      }

      console.log(
        '[LABIO MAFFT EXECUTOR] iniciando',
        job.id,
        `threads=${threads}`
      );

      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94){
          return;
        }

        progressSending=true;

        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn(
            '[LABIO MAFFT PROGRESS] falha ao atualizar',
            err?.message || err
          );
        }finally{
          progressSending=false;
        }
      },700);

      let mafft:any;

      try{
        mafft=await runMafftTask({
          inputContent,
          threads
        });
      }finally{
        clearInterval(progressTimer);
      }

      if(!mafft?.ok){
        throw new Error(
          mafft?.error ||
          mafft?.stderr ||
          'MAFFT não concluiu o alinhamento'
        );
      }

      await sendProgress(100);
      const elapsedMs=Number(
        mafft.elapsedMs ?? Date.now()-startedAt
      );
      const result={
        engine:mafft.engine || 'mafft',
        version:mafft.version || '7.525',
        strategy:mafft.strategy || 'FFT-NS-2',
        threads:mafft.threads ?? threads,
        sequence_count:mafft.sequenceCount,
        architecture:mafft.architecture,
        device:mafft.device,
        exit_code:mafft.exitCode,
        elapsed_ms:elapsedMs,
        output:mafft.stdout || ''
      };

      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:mafft.stdout || '',
            stderr:mafft.stderr || '',
            result
          })
        }
      );

      if(!completeResponse.ok){
        const body=await completeResponse.text();
        throw new Error(
          `MAFFT complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');

      const nodeAfter=await getStoredNode();

      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }

      console.log('[LABIO MAFFT EXECUTOR] concluído',job.id);
    }


    async function executeFreeSasaJob(job:any){
      if(!isFreeSasaTool(job.tool)){
        throw new Error(
          `Executor FreeSASA recebeu tool inválida: ${job.tool}`
        );
      }

      if(!isLabioFreeSasaAvailable()){
        throw new Error(
          'Módulo nativo LabioFreeSasa não está disponível'
        );
      }

      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const pdbContent=String(
        inputData.pdb_content ??
        inputData.input_content ??
        inputData.structure_content ??
        ''
      );

      if(!pdbContent.trim()){
        throw new Error(
          'FreeSASA requer input_data.pdb_content com PDB real'
        );
      }

      const storedNode=await getStoredNode();
      const threads=resolveJobThreads(
        storedNode,
        [
          parameters.threads,
          job?.resources?.threads,
          inputData.threads
        ]
      );
      const rawAlgorithm=String(
        parameters.algorithm ?? 'lee-richards'
      ).trim().toLowerCase().replace(/_/g,'-');
      const algorithm:
        'lee-richards'|'shrake-rupley'=
          rawAlgorithm === 'shrake-rupley'
            ? 'shrake-rupley'
            : 'lee-richards';
      const probeRadius=Number(parameters.probe_radius ?? 1.4);
      const resolution=Number(
        parameters.resolution ??
        (algorithm === 'shrake-rupley' ? 100 : 20)
      );
      const radii=String(parameters.radii ?? 'protor')
        .trim()
        .toLowerCase() === 'naccess'
          ? 'naccess' as const
          : 'protor' as const;
      const asBoolean=(value:unknown)=>
        value === true ||
        value === 1 ||
        String(value).trim().toLowerCase() === 'true';
      const includeHetatm=asBoolean(parameters.include_hetatm);
      const includeHydrogen=asBoolean(parameters.include_hydrogen);

      async function persistCurrentJob(status:string,progress:number){
        const currentRaw=await AsyncStorage.getItem('labio_current_job');
        const current=currentRaw ? JSON.parse(currentRaw) : {};

        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({
            ...current,
            id:job.id,
            tool:job.tool,
            status,
            progress,
            threads
          })
        );
      }

      async function sendProgress(progress:number){
        const normalizedProgress=Math.max(
          0,
          Math.min(100,Math.round(progress))
        );
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress:normalizedProgress})
          }
        );

        if(!response.ok){
          const body=await response.text();
          throw new Error(
            `FreeSASA progress HTTP ${response.status}: ${body}`
          );
        }

        await persistCurrentJob('running',normalizedProgress);
      }

      console.log(
        '[LABIO FREESASA EXECUTOR] iniciando',
        job.id,
        `threads=${threads}`
      );

      await sendProgress(1);
      const startedAt=Date.now();
      let lastProgress=1;
      let progressSending=false;
      const progressTimer=setInterval(async ()=>{
        if(progressSending || lastProgress>=94){
          return;
        }

        progressSending=true;

        try{
          lastProgress=Math.min(94,lastProgress+3);
          await sendProgress(lastProgress);
        }catch(err:any){
          console.warn(
            '[LABIO FREESASA PROGRESS] falha ao atualizar',
            err?.message || err
          );
        }finally{
          progressSending=false;
        }
      },700);

      let freesasa:any;

      try{
        freesasa=await runFreeSasaTask({
          pdbContent,
          threads,
          algorithm,
          probeRadius,
          resolution,
          radii,
          includeHetatm,
          includeHydrogen
        });
      }finally{
        clearInterval(progressTimer);
      }

      if(!freesasa?.ok){
        throw new Error(
          freesasa?.error ||
          freesasa?.stderr ||
          'FreeSASA não concluiu o cálculo'
        );
      }

      await sendProgress(100);
      const elapsedMs=Number(
        freesasa.elapsedMs ?? Date.now()-startedAt
      );
      const result={
        engine:freesasa.engine || 'freesasa',
        version:freesasa.version || '2.1.3',
        threads:freesasa.threads ?? threads,
        algorithm:freesasa.algorithm || algorithm,
        probe_radius:freesasa.probeRadius ?? probeRadius,
        resolution:freesasa.resolution ?? resolution,
        atom_count:freesasa.atomCount,
        total_area:freesasa.totalArea,
        apolar_area:freesasa.apolarArea,
        polar_area:freesasa.polarArea,
        architecture:freesasa.architecture,
        device:freesasa.device,
        exit_code:freesasa.exitCode,
        elapsed_ms:elapsedMs,
        output:freesasa.stdout || ''
      };

      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:freesasa.stdout || '',
            stderr:freesasa.stderr || '',
            result
          })
        }
      );

      if(!completeResponse.ok){
        const body=await completeResponse.text();
        throw new Error(
          `FreeSASA complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      await completeResponse.json();
      await persistCurrentJob('completed',100);
      await AsyncStorage.removeItem('labio_current_job');

      const nodeAfter=await getStoredNode();

      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }

      console.log('[LABIO FREESASA EXECUTOR] concluído',job.id);
    }

    async function executeOpenBabelJob(job:any){
      if(!isOpenBabelTool(job.tool)){
        throw new Error(`Executor Open Babel recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioOpenBabelAvailable()){
        throw new Error('Módulo nativo LabioOpenBabel não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const inputContent=String(
        inputData.input_content ?? inputData.molecule_content ?? ''
      );
      if(!inputContent.trim()){
        throw new Error('Open Babel requer input_data.input_content');
      }
      const inputFormat=String(parameters.input_format ?? inputData.input_format ?? 'smi');
      const outputFormat=String(parameters.output_format ?? inputData.output_format ?? 'sdf');
      const sendProgress=async (progress:number)=>{
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress})
          }
        );
        if(!response.ok) throw new Error(`Open Babel progress HTTP ${response.status}`);
      };
      console.log('[LABIO OPENBABEL EXECUTOR] iniciando',job.id,'threads=1');
      await sendProgress(1);
      const converted=await runOpenBabelTask({
        inputContent,
        inputFormat,
        outputFormat,
        addHydrogens:Boolean(parameters.add_hydrogens),
        generate3d:Boolean(parameters.generate_3d)
      });
      if(!converted?.ok){
        throw new Error(converted?.stderr || 'Open Babel não concluiu a conversão');
      }
      await sendProgress(100);
      const result={...converted,threads:1};
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:converted.output || converted.stdout || '',
            stderr:converted.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(`Open Babel complete HTTP ${completeResponse.status}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO OPENBABEL EXECUTOR] concluído',job.id);
    }

    async function executeGromacsJob(job:any){
      if(!isGromacsTool(job.tool)){
        throw new Error(`Executor GROMACS recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioGromacsAvailable()){
        throw new Error('Módulo nativo LabioGromacs não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const tprBase64=String(
        inputData.tpr_base64 ??
        inputData.input_base64 ??
        inputData.tpr_content_base64 ??
        ''
      );
      if(!tprBase64.trim()){
        throw new Error('GROMACS requer input_data.tpr_base64');
      }
      const executorNode=await getStoredNode();
      const threads=resolveJobThreads(executorNode,[
        parameters.threads,
        job?.resources?.threads,
        inputData.threads
      ]);
      const maxSteps=Math.max(0,Math.floor(Number(
        parameters.max_steps ?? parameters.nsteps ?? 0
      ) || 0));
      const sendProgress=async (progress:number)=>{
        const response=await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({progress})
          }
        );
        if(!response.ok) throw new Error(`GROMACS progress HTTP ${response.status}`);
      };
      console.log('[LABIO GROMACS EXECUTOR] iniciando',job.id,`threads=${threads}`);
      await sendProgress(1);
      const simulation=await runGromacsTask({tprBase64,threads,maxSteps});
      if(!simulation?.ok){
        throw new Error(simulation?.stderr || simulation?.stdout || 'GROMACS não concluiu a simulação');
      }
      await sendProgress(100);
      const result={...simulation,threads};
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:simulation.log || simulation.stdout || '',
            stderr:simulation.stderr || '',
            result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(`GROMACS complete HTTP ${completeResponse.status}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({...nodeAfter,current_job_id:null})
        );
      }
      console.log('[LABIO GROMACS EXECUTOR] concluído',job.id,`threads=${threads}`);
    }

    async function executeHyphyJob(job:any){
      if(!isHyPhyTool(job.tool)){
        throw new Error(`Executor HyPhy recebeu tool inválida: ${job.tool}`);
      }
      if(!isLabioHyphyAvailable()){
        throw new Error('Módulo nativo LabioHyphy não está disponível');
      }
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const analysis=String(parameters.analysis ?? inputData.analysis ?? 'fel');
      const alignmentBase64=String(
        inputData.alignment_base64 ?? inputData.input_base64 ?? ''
      );
      const scriptBase64=String(inputData.script_base64 ?? '');
      if(!alignmentBase64.trim() && !scriptBase64.trim()){
        throw new Error('HyPhy requer input_data.alignment_base64 ou script_base64');
      }
      const tree=String(inputData.tree ?? parameters.tree ?? '');
      const executorNode=await getStoredNode();
      const threads=resolveJobThreads(executorNode,[
        parameters.threads,
        job?.resources?.threads,
        inputData.threads
      ]);
      const sendProgress=async (progress:number)=>{
        const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/progress`,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({progress})
        });
        if(!response.ok) throw new Error(`HyPhy progress HTTP ${response.status}`);
      };
      console.log('[LABIO HYPHY EXECUTOR] iniciando',job.id,`threads=${threads}`);
      await sendProgress(1);
      const analysisResult=await runHyphyTask({
        analysis,alignmentBase64,tree,scriptBase64,threads
      });
      if(!analysisResult?.ok){
        throw new Error(
          analysisResult?.stderr || analysisResult?.stdout ||
          'HyPhy não concluiu a análise'
        );
      }
      await sendProgress(100);
      const result={...analysisResult,analysis,threads};
      const completeResponse=await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            stdout:analysisResult.output || analysisResult.stdout || '',
            stderr:analysisResult.stderr || '',result
          })
        }
      );
      if(!completeResponse.ok){
        throw new Error(`HyPhy complete HTTP ${completeResponse.status}`);
      }
      await completeResponse.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter){
        await AsyncStorage.setItem('labio_node',JSON.stringify({
          ...nodeAfter,current_job_id:null
        }));
      }
      console.log('[LABIO HYPHY EXECUTOR] concluído',job.id,`threads=${threads}`);
    }

    async function executeSpadesJob(job:any){
      if(!isSpadesTool(job.tool)) throw new Error(`Executor SPAdes recebeu tool inválida: ${job.tool}`);
      if(!isLabioPythonAvailable()) throw new Error('Runtime Python/SPAdes não está disponível');
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const embeddedTest=['embedded-test','official-test'].includes(String(inputData.dataset ?? '').toLowerCase());
      const reads1Content=embeddedTest ? '__LABIO_SPADES_EMBEDDED_TEST__' : String(inputData.reads1_content ?? inputData.input1_content ?? '');
      const reads2Content=embeddedTest ? '__LABIO_SPADES_EMBEDDED_TEST__' : String(inputData.reads2_content ?? inputData.input2_content ?? '');
      if(!reads1Content.trim() || !reads2Content.trim()){
        throw new Error('SPAdes requer reads1_content e reads2_content em FASTQ');
      }
      const node=await getStoredNode();
      const requestedThreads=resolveJobThreads(node,[parameters.threads,job?.resources?.threads,inputData.threads]);
      // SPAdes 4.2 reserves large aligned buffers per OpenMP worker. On this
      // 3.6 GB Android device more than one worker terminates spades-core.
      const threads=1;
      const mode=String(parameters.mode ?? 'isolate');
      const memoryGb=Math.max(1,Math.min(4,Math.floor(Number(parameters.memory_gb ?? 2) || 2)));
      let progress=3;
      const sendProgress=async (value:number)=>{
        const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/progress`,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({progress:value})
        });
        if(!response.ok) throw new Error(`SPAdes progress HTTP ${response.status}`);
      };
      await sendProgress(progress);
      const timer=setInterval(()=>{
        progress=Math.min(94,progress+3);
        sendProgress(progress).catch(err=>console.log('[LABIO SPADES progress]',err));
      },3000);
      let assembly:any;
      try{
        const attempts=embeddedTest ? 3 : 1;
        for(let attempt=1;attempt<=attempts;attempt+=1){
          assembly=await runSpadesTask({reads1Content,reads2Content,threads,mode,memoryGb});
          if(assembly?.ok) break;
          console.warn('[LABIO SPADES RETRY]',`tentativa ${attempt}/${attempts}`,String(assembly?.log ?? assembly?.stderr ?? '').slice(-1000));
        }
      }finally{
        clearInterval(timer);
      }
      if(!assembly?.ok) throw new Error(assembly?.stderr || assembly?.log || 'SPAdes não concluiu a montagem');
      await sendProgress(100);
      // Keep the completion payload compact: the full SPAdes log can be very
      // large and is already represented by its useful tail in history.
      const result={
        ok:true,
        exitCode:Number(assembly.exitCode ?? 0),
        contigs:String(assembly.contigs ?? ''),
        scaffolds:String(assembly.scaffolds ?? ''),
        log:String(assembly.log ?? '').slice(-16000),
        threads,requestedThreads,mode,memoryGb,
      };
      const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/complete`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({stdout:result.contigs || String(assembly.stdout ?? ''),stderr:String(assembly.stderr ?? ''),result})
      });
      if(!response.ok) throw new Error(`SPAdes complete HTTP ${response.status}`);
      await response.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter) await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
    }

    async function executeBiopythonJob(job:any){
      if(!isBiopythonTool(job.tool)) throw new Error(`Executor Biopython recebeu tool inválida: ${job.tool}`);
      if(!isLabioPythonAvailable()) throw new Error('Runtime Biopython não está disponível');
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const sequenceContent=String(inputData.sequence_content ?? inputData.input_content ?? '');
      if(!sequenceContent.trim()) throw new Error('Biopython requer sequence_content');
      const operation=String(parameters.operation ?? inputData.operation ?? 'summary');
      const node=await getStoredNode();
      const requested=resolveJobThreads(node,[parameters.threads,job?.resources?.threads,inputData.threads]);
      const threads=1;
      const sendProgress=async (progress:number)=>{
        const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/progress`,{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress})
        });
        if(!response.ok) throw new Error(`Biopython progress HTTP ${response.status}`);
      };
      await sendProgress(10);
      const analysis=await runBiopythonTask({operation,sequenceContent,threads});
      await sendProgress(100);
      const result={...analysis,threads,requestedThreads:requested};
      const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/complete`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({stdout:String(analysis.output ?? ''),stderr:'',result})
      });
      if(!response.ok) throw new Error(`Biopython complete HTTP ${response.status}`);
      await response.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter) await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
    }

    async function executeMlInferenceJob(job:any){
      if(!isMlInferenceTool(job.tool)) throw new Error(`Executor ML recebeu tool inválida: ${job.tool}`);
      const inputData=job?.input_data || {};
      const parameters=job?.parameters || {};
      const features=Array.isArray(inputData.features) ? inputData.features.map(Number) : [];
      const model=String(parameters.model ?? inputData.model ?? 'embedded-linear-v1');
      if(model!=='embedded-linear-v1') throw new Error(`Modelo ML não homologado no dispositivo: ${model}`);
      const node=await getStoredNode();
      const threads=resolveJobThreads(node,[parameters.threads,job?.resources?.threads,inputData.threads]);
      const sendProgress=async (progress:number)=>{
        const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/progress`,{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress})
        });
        if(!response.ok) throw new Error(`ML progress HTTP ${response.status}`);
      };
      await sendProgress(10);
      const inference=await Promise.race([
        runLabioMlInference({features,threads}),
        new Promise<never>((_,reject)=>{
          setTimeout(
            ()=>reject(new Error('Inferência ML excedeu o limite de 45 segundos.')),
            45_000
          );
        })
      ]);
      await sendProgress(100);
      const stdout=JSON.stringify(inference,null,2);
      const response=await labioApiFetch(`${LABIO_API}/mobile/jobs/${job.id}/complete`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({stdout,stderr:'',result:inference})
      });
      if(!response.ok) throw new Error(`ML complete HTTP ${response.status}`);
      await response.json();
      await AsyncStorage.removeItem('labio_current_job');
      const nodeAfter=await getStoredNode();
      if(nodeAfter) await AsyncStorage.setItem('labio_node',JSON.stringify({...nodeAfter,current_job_id:null}));
    }


    async function executeDockingJob(job:any){
      if(job.tool !== 'docking'){
        throw new Error(
          `Executor Vina recebeu tool inválida: ${job.tool}`
        );
      }

      console.log(
        '[LABIO DOCKING EXECUTOR] iniciando',
        job.id
      );

      async function sendProgress(progress:number){
        const normalizedProgress = Math.max(
          0,
          Math.min(100, Math.round(progress))
        );

        const response = await labioApiFetch(
          `${LABIO_API}/mobile/jobs/${job.id}/progress`,
          {
            method:'POST',
            headers:{
              'Content-Type':'application/json'
            },
            body:JSON.stringify({
              progress:normalizedProgress
            })
          }
        );

        if(!response.ok){
          const body = await response.text();

          throw new Error(
            `Docking progress HTTP ${response.status}: ${body}`
          );
        }
      }

      await sendProgress(1);

      const startedAt = Date.now();

      const executorNode =
        await getStoredNode();

      const totalCpuThreads = positiveThreadCount(
        executorNode?.cpu_threads
      ) || 1;

      const cpuThreads = resolveJobThreads(
        executorNode,
        [
          job?.parameters?.threads,
          job?.resources?.threads,
          job?.input_data?.threads
        ]
      );
      const exhaustiveness=Math.max(1,Math.min(32,Math.floor(Number(job?.parameters?.exhaustiveness ?? job?.input_data?.exhaustiveness ?? 1) || 1)));
      const numModes=Math.max(1,Math.min(20,Math.floor(Number(job?.parameters?.num_modes ?? job?.input_data?.num_modes ?? 3) || 3)));
      const maxEvals=Math.max(0,Math.min(100000000,Math.floor(Number(job?.parameters?.max_evals ?? job?.input_data?.max_evals ?? 0) || 0)));
      // Vina parallelizes independent search runs. More workers than
      // exhaustiveness add memory pressure without adding useful parallelism.
      const vinaCpuThreads=Math.max(1,Math.min(cpuThreads,exhaustiveness));

      console.log(
        '[LABIO DOCKING CPU]',
        `usando ${cpuThreads}/${totalCpuThreads} threads`
      );

      /*
       * Aprende a duração média do docking neste aparelho
       * para esta quantidade de threads.
       *
       * Na primeira execução usamos 5 minutos como estimativa.
       * Depois, cada docking real corrige essa estimativa.
       */
      const estimateKey =
        `labio_docking_estimate_ms_v1_${cpuThreads}`;

      const storedEstimateRaw =
        await AsyncStorage.getItem(estimateKey);

      const storedEstimate =
        Number(storedEstimateRaw || 0);

      const estimatedMs =
        Number.isFinite(storedEstimate) &&
        storedEstimate > 10000
          ? storedEstimate
          : 5 * 60 * 1000;

      console.log(
        '[LABIO DOCKING ESTIMATE]',
        `estimativa inicial ${Math.round(estimatedMs / 1000)}s`
      );

      let lastProgress = 1;
      let progressSending = false;

      /*
       * Progresso estimado:
       *
       * 0 -> duração estimada:
       * sobe de 1% até aproximadamente 85%.
       *
       * Se ultrapassar a duração estimada:
       * continua avançando lentamente até no máximo 94%.
       *
       * 100% só é enviado depois que o Vina realmente termina.
       */
      const calculateEstimatedProgress = ()=>{
        const elapsedMs =
          Date.now() - startedAt;

        const ratio =
          elapsedMs / estimatedMs;

        let value:number;

        if(ratio <= 1){
          value =
            1 + (ratio * 84);
        }else{
          value =
            85 + Math.min(
              9,
              (ratio - 1) * 4.5
            );
        }

        return Math.max(
          lastProgress,
          Math.min(
            94,
            Math.floor(value)
          )
        );
      };

      const progressTimer = setInterval(
        async ()=>{
          if(progressSending){
            return;
          }

          const nextProgress =
            calculateEstimatedProgress();

          if(nextProgress <= lastProgress){
            return;
          }

          progressSending = true;

          try{
            await sendProgress(nextProgress);

            lastProgress =
              nextProgress;

            const elapsedMs =
              Date.now() - startedAt;

            const remainingMs =
              Math.max(
                0,
                estimatedMs - elapsedMs
              );

            console.log(
              '[LABIO DOCKING PROGRESS]',
              `${lastProgress}%`,
              `elapsed=${Math.round(elapsedMs / 1000)}s`,
              `eta≈${Math.round(remainingMs / 1000)}s`
            );

          }catch(err:any){
            /*
             * Falha de atualização visual não deve
             * cancelar um docking científico em andamento.
             */
            console.warn(
              '[LABIO DOCKING PROGRESS] falha ao atualizar',
              err?.message || err
            );

          }finally{
            progressSending = false;
          }
        },
        10000
      );

      let docking:any;

      try{
        /*
         * JS -> Expo Module -> Kotlin -> JNI -> C++ -> AutoDock Vina
         */
        docking = await realDockingTest(
          vinaCpuThreads,
          exhaustiveness,
          numModes,
          maxEvals
        );

      }finally{
        clearInterval(progressTimer);
      }

      if(!docking?.ok){
        throw new Error(
          docking?.message ||
          'AutoDock Vina não concluiu o docking'
        );
      }

      const elapsedMs =
        Number(
          docking.elapsed_ms ||
          (Date.now() - startedAt)
        );

      /*
       * Atualiza a estimativa usando média móvel.
       *
       * 70% histórico + 30% execução atual.
       * Isso evita mudanças bruscas entre Jobs.
       */
      const learnedEstimate =
        storedEstimate > 10000
          ? Math.round(
              storedEstimate * 0.70 +
              elapsedMs * 0.30
            )
          : Math.round(elapsedMs);

      await AsyncStorage.setItem(
        estimateKey,
        String(learnedEstimate)
      );

      console.log(
        '[LABIO DOCKING ESTIMATE]',
        `real=${Math.round(elapsedMs / 1000)}s`,
        `nova_estimativa=${Math.round(learnedEstimate / 1000)}s`
      );

      /*
       * O Vina terminou de verdade.
       * Agora sim podemos mostrar 100%.
       */
      await sendProgress(100);

      const result = {
        engine:docking.engine,
        threads:cpuThreads,
        effective_threads:vinaCpuThreads,
        exhaustiveness,
        num_modes:numModes,
        max_evals:maxEvals,
        architecture:docking.architecture,
        device:docking.device,
        elapsed_ms:elapsedMs,
        receptor_path:docking.receptor_path,
        ligand_path:docking.ligand_path,
        message:docking.message
      };

      const completeResponse = await labioApiFetch(
        `${LABIO_API}/mobile/jobs/${job.id}/complete`,
        {
          method:'POST',
          headers:{
            'Content-Type':'application/json'
          },
          body:JSON.stringify({
            stdout:[
              'LABIO Mobile docking executor',
              `engine: ${docking.engine}`,
              `elapsed_ms: ${elapsedMs}`,
              docking.message
            ].join('\n'),
            stderr:'',
            result
          })
        }
      );

      if(!completeResponse.ok){
        const body =
          await completeResponse.text();

        throw new Error(
          `Docking complete HTTP ${completeResponse.status}: ${body}`
        );
      }

      const completed =
        await completeResponse.json();

      await AsyncStorage.removeItem(
        'labio_current_job'
      );

      const storedNode =
        await getStoredNode();

      if(storedNode){
        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({
            ...storedNode,
            current_job_id:null
          })
        );
      }

      console.log(
        '[LABIO DOCKING EXECUTOR] concluído',
        completed
      );
    }


    async function claimGlobal(){
      if(claiming){
        return;
      }

      claiming=true;

      let claimedJob:any = null;

      try{
        const node = await getStoredNode();

        if(!node){
          return;
        }

        if(node.current_job_id){
          return;
        }

        const workerPaused =
          await AsyncStorage.getItem(
            'labio_worker_paused'
          );

        if(workerPaused === '1'){
          return;
        }

        const response = await labioApiFetch(
          `${LABIO_API}/nodes/${node.id}/claim`,
          {
            method:'POST',
            headers:{
              'Authorization':`Bearer ${await AsyncStorage.getItem('labio_access_token')}`
            }
          }
        );

        if(response.status === 404){
          await AsyncStorage.removeItem('labio_node');
          await recoverStoredNode();
          return;
        }

        if(response.status === 409){
          return;
        }

        if(!response.ok){
          throw new Error(`Claim HTTP ${response.status}`);
        }

        const data = await response.json();

        if(!data.claimed){
          return;
        }

        claimedJob = data.job;

        await AsyncStorage.setItem(
          'labio_current_job',
          JSON.stringify({
            id: data.job?.id,
            tool: data.job?.tool,
            status: data.job?.status || 'running',
            progress: data.job?.progress ?? 0,
            node_id: data.job?.node_id ?? null,
            credits_reward: data.job?.credits_reward ?? 0,
            created_at: data.job?.created_at ?? null,
            started_at: data.job?.started_at ?? null
          })
        );

        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify({
            ...node,
            current_job_id:data.job.id
          })
        );

        console.log(
          '[LABIO JOB RECEBIDO]',
          node.name,
          data.job.id,
          data.job.tool
        );

        if(data.job.tool === 'docking'){
          await executeDockingJob(
            data.job
          );
        }else if(data.job.tool === 'fastp'){
          await executeFastpJob(
            data.job
          );
        }else if(isBlastTool(data.job.tool)){
          await executeBlastJob(
            data.job
          );
        }else if(isMmseqsTool(data.job.tool)){
          await executeMmseqsJob(
            data.job
          );
        }else if(isMafftTool(data.job.tool)){
          await executeMafftJob(
            data.job
          );
        }else if(isMuscleTool(data.job.tool)){
          await executeMuscleJob(
            data.job
          );
        }else if(isClustaloTool(data.job.tool)){
          await executeClustaloJob(
            data.job
          );
        }else if(isSeqKitTool(data.job.tool)){
          await executeSeqKitJob(
            data.job
          );
        }else if(isFeatureCountsTool(data.job.tool)){
          await executeFeatureCountsJob(
            data.job
          );
        }else if(isIqTreeTool(data.job.tool)){
          await executeIqTreeJob(
            data.job
          );
        }else if(isMinimap2Tool(data.job.tool)){
          await executeMinimap2Job(
            data.job
          );
        }else if(isSamtoolsTool(data.job.tool)){
          await executeSamtoolsJob(
            data.job
          );
        }else if(isBcftoolsTool(data.job.tool)){
          await executeBcftoolsJob(
            data.job
          );
        }else if(isBedtoolsTool(data.job.tool)){
          await executeBedtoolsJob(
            data.job
          );
        }else if(isFreeSasaTool(data.job.tool)){
          await executeFreeSasaJob(
            data.job
          );
        }else if(isOpenBabelTool(data.job.tool)){
          await executeOpenBabelJob(
            data.job
          );
        }else if(isGromacsTool(data.job.tool)){
          await executeGromacsJob(
            data.job
          );
        }else if(isHyPhyTool(data.job.tool)){
          await executeHyphyJob(
            data.job
          );
        }else if(isSpadesTool(data.job.tool)){
          await executeSpadesJob(
            data.job
          );
        }else if(isBiopythonTool(data.job.tool)){
          await executeBiopythonJob(
            data.job
          );
        }else if(isMlInferenceTool(data.job.tool)){
          await executeMlInferenceJob(
            data.job
          );
        }else{
          await executeMobileBasicJob(
            data.job
          );
        }

        await AsyncStorage.setItem(
          'labio_jobs_initial_tab',
          'completed'
        );

      }catch(err:any){
        const errorMessage =
          err?.message ||
          String(err);

        console.log(
          '[LABIO claim error]',
          errorMessage
        );

        if(claimedJob?.id){
          try{
            const failResponse =
              await labioApiFetch(
                `${LABIO_API}/mobile/jobs/${claimedJob.id}/fail`,
                {
                  method:'POST',
                  headers:{
                    'Content-Type':'application/json'
                  },
                  body:JSON.stringify({
                    error:errorMessage,
                    stderr:errorMessage,
                    result:{
                      tool:claimedJob.tool,
                      executor:'mobile'
                    }
                  })
                }
              );

            if(!failResponse.ok){
              const body =
                await failResponse.text();

              console.warn(
                '[LABIO JOB FAIL] backend recusou',
                failResponse.status,
                body
              );
            }else{
              console.log(
                '[LABIO JOB FAIL] job marcado como failed',
                claimedJob.id
              );
            }

          }catch(failErr:any){
            console.warn(
              '[LABIO JOB FAIL] não foi possível reportar falha',
              failErr?.message || failErr
            );
          }
        }

        await AsyncStorage.removeItem(
          'labio_current_job'
        );

        const storedNode =
          await getStoredNode();

        if(storedNode){
          await AsyncStorage.setItem(
            'labio_node',
            JSON.stringify({
              ...storedNode,
              current_job_id:null
            })
          );
        }

      }finally{
        if(claimedJob){
          await cleanupJobArtifacts(claimedJob);
        }
        claiming=false;
      }
    }

    async function recoverStoredNode():Promise<LabioNode|null>{
      const existing = await getStoredNode();

      try{
        const token = await AsyncStorage.getItem(
          'labio_access_token'
        );

        if(!token){
          console.log(
            '[LABIO NODE RECOVERY] sem token'
          );
          return null;
        }

        const response = await labioApiFetch(
          `${LABIO_API}/me/nodes`,
          {
            headers:{
              'Authorization':`Bearer ${token}`
            }
          }
        );

        if(!response.ok){
          throw new Error(
            `GET /me/nodes HTTP ${response.status}`
          );
        }

        const data = await response.json();

        const nodes:LabioNode[] =
          Array.isArray(data)
            ? data
            : Array.isArray(data?.nodes)
              ? data.nodes
              : [];

        const normalize = (value:any) =>
          String(value || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g,'');

        const currentModel =
          normalize(Device.modelName);

        console.log(
          '[LABIO NODE RECOVERY] modelo:',
          Device.modelName,
          'nodes:',
          nodes.map(n=>({
            id:n.id,
            name:n.name
          }))
        );

        let selected = existing
          ? nodes.find(node=>node.id===existing.id)
          : undefined;

        if(!selected){
          selected = nodes.find(node=>{
            const nodeName = normalize(node.name);

            return (
              currentModel.length > 0 &&
              (
                nodeName.includes(currentModel) ||
                currentModel.includes(nodeName)
              )
            );
          });
        }

        if(!selected){
          const androidNodes =
            nodes.filter(node=>{
              const platform =
                normalize((node as any).platform);

              const name =
                normalize(node.name);

              return (
                platform.includes('android') ||
                name.includes('labiomobile')
              );
            });

          if(androidNodes.length === 1){
            selected = androidNodes[0];
          }
        }

        if(!selected){
          console.log(
            '[LABIO NODE RECOVERY] registrando este aparelho para a conta atual'
          );

          const totalMemoryMb=Math.max(
            0,
            Math.round((Device.totalMemory || 0) / 1024 / 1024)
          );
          const cpuThreads=getLabioAvailableProcessors(existing?.cpu_threads);
          const registerResponse=await labioApiFetch(
            `${LABIO_API}/nodes/register`,
            {
              method:'POST',
              headers:{
                'Content-Type':'application/json',
                'Authorization':`Bearer ${token}`
              },
              body:JSON.stringify({
                name:`LABIO Mobile - ${Device.modelName || Device.deviceName || 'Android'}`,
                platform:Platform.OS,
                architecture:'arm64-v8a',
                cpu_threads:cpuThreads,
                memory_mb:totalMemoryMb
              })
            }
          );

          if(!registerResponse.ok){
            throw new Error(
              `POST /nodes/register HTTP ${registerResponse.status}`
            );
          }

          selected=await registerResponse.json();
        }

        if(!selected){
          throw new Error('O backend não retornou um nó válido.');
        }

        await AsyncStorage.setItem(
          'labio_node',
          JSON.stringify(selected)
        );

        console.log(
          '[LABIO NODE RECOVERY] nó restaurado:',
          selected.id,
          selected.name
        );

        return selected;

      }catch(err:any){
        console.log(
          '[LABIO NODE RECOVERY ERROR]',
          err?.message || err
        );

        return null;
      }
    }

    async function startLoops(){
      await recoverStoredNode();

      await heartbeatGlobal();

      if(deviceLegalAccepted){
        await ensureLabioBackgroundStarted();
      }

      if(!mounted){
        return;
      }

      await claimGlobal();

      await sendLabioTelemetry();

      heartbeatTimer = setInterval(
        heartbeatGlobal,
        15000
      );

      claimTimer = setInterval(
        claimGlobal,
        10000
      );

      telemetryTimer = setInterval(
        sendLabioTelemetry,
        30000
      );

      let backgroundTicks=0;
      backgroundSubscription=addLabioBackgroundTickListener(()=>{
        backgroundTicks+=1;
        heartbeatGlobal();
        claimGlobal();
        if(backgroundTicks%3===0) sendLabioTelemetry();
      });

      appStateSubscription=AppState.addEventListener('change',nextState=>{
        if(nextState==='active'){
          heartbeatGlobal();
          claimGlobal();
          sendLabioTelemetry();
          if(deviceLegalAccepted){
            ensureLabioBackgroundStarted().catch(err=>
              console.log('[LABIO BACKGROUND RESUME]',err?.message || err)
            );
          }
        }
      });
    }

    startLoops();

    return ()=>{
      mounted=false;

      if(heartbeatTimer){
        clearInterval(heartbeatTimer);
      }

      if(claimTimer){
        clearInterval(claimTimer);
      }

      if(telemetryTimer){
        clearInterval(telemetryTimer);
      }
      backgroundSubscription?.remove();
      appStateSubscription?.remove();
    };
  },[authUser?.id,deviceLegalAccepted]);

  async function handleLogout(){
    await AsyncStorage.removeItem('labio_access_token');
    await AsyncStorage.removeItem('labio_user');
    await AsyncStorage.removeItem('labio_researcher_profile');
    rememberLabioAccessToken(null);
    labioJobsSnapshot=null;
    labioCreditsSnapshot=null;
    await stopLabioBackground();

    setAuthUser(null);
    setScreen('login');

    console.log('[LABIO AUTH] logout');
  }

  if(!sessionChecked){
    return (
      <ThemeContext.Provider value={{dark,setDark}}>
        <ScreenShell>
          <StartupNetworkAnimation/>
        </ScreenShell>
      </ThemeContext.Provider>
    );
  }

  return (
    <ThemeContext.Provider value={{dark,setDark}}>
      <StatusBar
        barStyle={dark?'light-content':'dark-content'}
        backgroundColor={themeColors(dark).bg}
      />

      <AppRouter
        screen={screen}
        setScreen={setScreen}
        onLogout={handleLogout}
        selectedJobId={selectedJobId}
        setSelectedJobId={setSelectedJobId}
        legalBack={legalBack}
        deviceLegalAccepted={deviceLegalAccepted}
        onAcceptDeviceLegal={acceptDeviceLegal}
        onAuthenticated={handleAuthenticated}
        registrationUser={registrationUser}
      />
    </ThemeContext.Provider>
  );
}

const s=StyleSheet.create({
  flex:{flex:1}, safe:{flex:1,backgroundColor:C.bg,paddingTop:Platform.OS==='android' ? StatusBar.currentHeight : 0}, page:{paddingHorizontal:16,paddingBottom:20},
  header:{height:62,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:2},
  side:{width:40},brandRow:{flexDirection:'row',alignItems:'center',gap:6},brandLabio:{fontSize:20,fontWeight:'800',color:C.navy},
  brandMobile:{fontSize:20,fontWeight:'700',color:C.teal,marginLeft:-5},notifyDot:{position:'absolute',width:7,height:7,borderRadius:4,backgroundColor:C.teal,right:0,top:0},

  card:{backgroundColor:'#fff',borderRadius:18,borderWidth:1,borderColor:C.border,padding:15,shadowColor:'#0A1D3D',shadowOpacity:.06,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:2},
  authContent:{padding:28,paddingBottom:35,minHeight:'100%',backgroundColor:'#fff'},backRow:{width:45,marginTop:4},authBrand:{alignItems:'center',marginTop:12,marginBottom:50},
  authLabio:{fontSize:48,color:C.navy,fontWeight:'500'},authMobile:{fontSize:35,color:C.teal,fontWeight:'600',marginTop:-7},authTitle:{fontSize:26,fontWeight:'800',color:C.navy,marginBottom:22},
  field:{height:52,borderWidth:1.3,borderColor:'#CBD3DE',borderRadius:14,flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:16,backgroundColor:'#fff'},input:{flex:1,fontSize:17,color:C.navy},
  forgot:{color:C.teal,fontSize:16,fontWeight:'700',marginVertical:14},primary:{height:50,borderRadius:12,backgroundColor:C.teal,alignItems:'center',justifyContent:'center'},primaryText:{color:'#fff',fontSize:16,fontWeight:'800'},
  or:{flexDirection:'row',alignItems:'center',gap:17,marginVertical:28},orLine:{height:1,backgroundColor:'#D9DEE5',flex:1},orText:{fontWeight:'800',color:C.navy,fontSize:17},
  google:{height:60,borderWidth:1.2,borderColor:'#CBD3DE',borderRadius:13,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:18},googleG:{fontSize:28,fontWeight:'900',color:'#4285F4'},googleText:{fontSize:17,fontWeight:'800',color:C.navy},
  authFooter:{textAlign:'center',fontSize:16,fontWeight:'800',color:C.navy,marginTop:62},terms:{flexDirection:'row',alignItems:'center',gap:14,marginVertical:22},checkBox:{width:25,height:25,borderWidth:2,borderColor:C.navy,borderRadius:4,alignItems:'center',justifyContent:'center'},termsText:{fontSize:16,lineHeight:24,color:C.navy,fontWeight:'600'},
  nodeCard:{minHeight:148,flexDirection:'row',alignItems:'center',paddingVertical:20},statusRow:{flexDirection:'row',alignItems:'center'},tealLabel:{fontSize:14,fontWeight:'800',color:C.teal},greenDot:{width:10,height:10,borderRadius:5,backgroundColor:C.green,marginLeft:8},
  online:{fontSize:30,fontWeight:'800',color:C.navy,marginTop:10},bigMuted:{fontSize:14,lineHeight:21,color:C.muted,marginTop:8},
  networkStatusVisual:{width:132,alignItems:'center',justifyContent:'center'},networkOrb:{width:96,height:96,alignItems:'center',justifyContent:'center'},ring:{position:'absolute',width:96,height:96,borderRadius:48,borderWidth:9,borderColor:'#D8F1EC',borderTopColor:C.teal,borderRightColor:C.green},networkLogoCore:{width:76,height:76,borderRadius:38,backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center',shadowColor:'#0A1D3D',shadowOpacity:.08,shadowRadius:8,shadowOffset:{width:0,height:3},elevation:2},networkOnlinePill:{marginTop:9,minHeight:25,borderRadius:13,backgroundColor:'#E9F8F3',paddingHorizontal:9,flexDirection:'row',alignItems:'center',justifyContent:'center'},networkPulseDot:{width:7,height:7,borderRadius:4,backgroundColor:C.green,marginRight:6},networkOnlineText:{fontSize:10.5,fontWeight:'800',color:C.teal},networkTotalText:{fontSize:9.5,textAlign:'center',marginTop:5},
  section:{fontSize:15,fontWeight:'800',color:C.navy,marginBottom:14},between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},balance:{fontSize:32,fontWeight:'800',color:C.navy},creditLabel:{fontSize:13,fontWeight:'800',color:C.teal},coin:{width:68,height:68,borderRadius:34,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},
  jobRow:{flexDirection:'row',alignItems:'center',gap:12},jobIcon:{width:52,height:52,borderRadius:16,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},jobTitle:{fontSize:15,fontWeight:'800',color:C.navy},meta:{fontSize:12,color:C.muted,marginTop:4},
  reward:{fontSize:21,fontWeight:'800',color:C.green,textAlign:'right'},rewardSub:{fontSize:14,color:C.green,textAlign:'right'},track:{height:10,borderRadius:8,backgroundColor:'#D9F0EB',overflow:'hidden',marginVertical:16},fill:{height:'100%',backgroundColor:C.green,borderRadius:8},percent:{fontSize:14,fontWeight:'800',color:C.navy},
  metrics:{flexDirection:'row'},metric:{flex:1,alignItems:'center'},metricLabel:{fontSize:9.5,fontWeight:'700',color:C.navy,marginTop:5},metricValue:{fontSize:16,fontWeight:'800',color:C.navy,marginTop:4,textAlign:'center'},metricSub:{fontSize:11,color:C.muted,marginTop:2},
  manage:{marginTop:10,minHeight:60,borderRadius:22,borderWidth:1,borderColor:'#BFE9E2',backgroundColor:'#EAF8F5',padding:16,flexDirection:'row',alignItems:'center',gap:14},manageTitle:{fontSize:15,fontWeight:'800',color:C.navy},manageSub:{fontSize:12,color:C.muted,marginTop:4},
  bottomNav:{height:68,backgroundColor:'#fff',borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',paddingTop:4,paddingBottom:4},navItem:{flex:1,alignItems:'center',justifyContent:'center',gap:1},navIconWrap:{width:38,height:30,borderRadius:15,alignItems:'center',justifyContent:'center'},navText:{fontSize:10,color:C.navy},
  pageTitle:{fontSize:26,fontWeight:'800',color:C.navy,marginTop:2},pageSub:{fontSize:13,color:C.muted,marginTop:5,marginBottom:14},tabs:{height:58,borderRadius:18,borderWidth:1,borderColor:C.border,backgroundColor:'#fff',flexDirection:'row',overflow:'hidden'},tab:{flex:1,alignItems:'center',justifyContent:'center'},tabOn:{borderBottomWidth:4,borderBottomColor:C.teal},tabText:{fontSize:12,fontWeight:'700',color:C.navy},activeTitle:{fontSize:16,fontWeight:'800',color:C.teal,marginVertical:14},
  jobCard:{flexDirection:'row',gap:12,padding:14,marginBottom:14},tag:{alignSelf:'flex-start',backgroundColor:'#EDF3FF',paddingHorizontal:11,paddingVertical:6,borderRadius:8,marginTop:8},tagText:{fontSize:12,fontWeight:'700',color:C.navy},estTime:{fontSize:14,fontWeight:'800',color:C.navy,marginTop:3},priority:{marginTop:17,paddingHorizontal:12,paddingVertical:7,borderRadius:8},
  infoBox:{backgroundColor:'#EAF2FF',borderRadius:18,borderWidth:1,padding:16,flexDirection:'row',alignItems:'center',gap:14},infoI:{width:40,height:40,borderRadius:20,backgroundColor:C.blue,color:'#fff',fontSize:22,fontWeight:'800',textAlign:'center',textAlignVertical:'center'},infoTitle:{fontSize:16,fontWeight:'800',color:C.navy},infoSub:{fontSize:12,color:C.muted,lineHeight:18,marginTop:4},
  helpStepIcon:{width:48,height:48,borderRadius:16,alignItems:'center',justifyContent:'center'},helpControl:{marginTop:14,borderRadius:18,borderWidth:1,padding:16,flexDirection:'row',alignItems:'center',gap:14},
  legalNumber:{width:30,height:30,borderRadius:10,alignItems:'center',justifyContent:'center'},legalLink:{color:C.blue,fontSize:13,fontWeight:'800',textDecorationLine:'underline'},
  jobHero:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},running:{backgroundColor:'#E9F8F3',paddingHorizontal:10,paddingVertical:6,borderRadius:8},runningText:{color:C.teal,fontWeight:'800'},jobBig:{fontSize:26,fontWeight:'800',color:C.navy,marginTop:9},jobIdBig:{fontSize:14,color:C.muted,marginTop:3},jobBigIcon:{width:82,height:82,borderRadius:20,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},progressTitle:{fontSize:18,fontWeight:'700',color:C.navy},progressPc:{fontSize:30,fontWeight:'800',color:C.teal},
  infoTable:{backgroundColor:'#F0F9F7',borderRadius:20,paddingHorizontal:16,paddingVertical:8,marginTop:12},infoRow:{height:58,borderBottomWidth:1,borderBottomColor:'#DCEAE7',flexDirection:'row',alignItems:'center',gap:14},infoLabel:{flex:1,color:C.muted,fontSize:15},infoValue:{color:C.muted,fontSize:15},
  tip:{marginVertical:14,padding:14,borderRadius:16,backgroundColor:'#EAF8F5',flexDirection:'row',alignItems:'center',gap:12},tipTitle:{fontSize:15,fontWeight:'800',color:C.navy},tipSub:{fontSize:11,color:C.muted,marginTop:3},danger:{height:54,borderRadius:12,borderWidth:1.4,borderColor:C.red,alignItems:'center',justifyContent:'center',marginTop:12},dangerText:{fontWeight:'800',fontSize:16,color:C.red},simulate:{padding:14,alignItems:'center'},simulateText:{fontWeight:'700',color:C.teal},
  completeHero:{backgroundColor:'#EAF8F5',borderRadius:22,padding:24,alignItems:'center'},checkCircle:{width:88,height:88,borderRadius:44,backgroundColor:C.green,alignItems:'center',justifyContent:'center'},completeTitle:{fontSize:26,fontWeight:'800',color:C.navy,marginTop:12},completeSub:{textAlign:'center',fontSize:14,color:C.muted,lineHeight:25,marginTop:7},completeCredits:{fontSize:44,fontWeight:'800',color:C.green,marginTop:12},
  fileRow:{height:72,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:12},fileTitle:{fontSize:14,fontWeight:'800',color:C.navy},outline:{height:54,borderRadius:12,borderWidth:1.5,borderColor:C.teal,alignItems:'center',justifyContent:'center'},outlineText:{fontWeight:'800',fontSize:16,color:C.teal},
  dateTitle:{fontSize:16,fontWeight:'700',color:C.navy,marginVertical:14},historyCard:{flexDirection:'row',gap:12,padding:13,marginBottom:12},historySummary:{alignItems:'flex-end',minWidth:112},historyCredits:{minHeight:30,borderRadius:10,paddingHorizontal:9,paddingVertical:5,marginTop:8,flexDirection:'row',alignItems:'center',gap:5},historyCreditsValue:{fontSize:15,fontWeight:'900'},historyCreditsLabel:{fontSize:9,fontWeight:'900',marginTop:4,textAlign:'right'},creditMain:{flexDirection:'row',alignItems:'center',gap:18},creditSplit:{borderTopWidth:1,borderTopColor:C.border,marginTop:20,paddingTop:18,flexDirection:'row',justifyContent:'space-around'},
  socialRewardsBox:{marginTop:18,paddingTop:16,borderTopWidth:1,gap:10},socialRewardRow:{minHeight:66,borderWidth:1,borderRadius:16,padding:10,flexDirection:'row',alignItems:'center',gap:11},socialRewardIcon:{width:42,height:42,borderRadius:13,alignItems:'center',justifyContent:'center'},socialRewardBadge:{minWidth:42,height:30,borderRadius:15,paddingHorizontal:9,alignItems:'center',justifyContent:'center'},socialRewardBadgeText:{color:'#fff',fontSize:12,fontWeight:'900'},
  txRow:{height:72,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:12},txIcon:{width:42,height:42,borderRadius:21,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},nodeSmall:{flexDirection:'row',alignItems:'center',gap:18},ringSmall:{width:100,height:100,borderRadius:50,borderWidth:11,borderColor:'#DDF1EE',borderTopColor:C.teal,borderRightColor:C.green,alignItems:'center',justifyContent:'center'},
  switchRow:{height:62,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:12},settingsSection:{fontSize:16,fontWeight:'800',color:C.teal,marginVertical:12},settingRow:{minHeight:50,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:14},settingTitle:{fontSize:14,fontWeight:'700',color:C.navy,flex:1},
  detailRow:{minHeight:52,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  detailLabel:{fontSize:14,fontWeight:'700',color:C.navy},
  detailSub:{fontSize:11,color:C.muted,marginTop:3,maxWidth:260},
  detailValue:{fontSize:13,color:C.muted,fontWeight:'600'},
  detailCaption:{fontSize:11,fontWeight:'800',color:C.teal,marginBottom:6,marginTop:12},
  detailInput:{height:48,borderWidth:1,borderColor:C.border,borderRadius:10,paddingHorizontal:12,fontSize:15,color:C.navy,backgroundColor:'#fff'},
  profilePhotoSection:{flexDirection:'row',alignItems:'center',gap:15,paddingBottom:14,borderBottomWidth:1,borderBottomColor:C.border},
  profileAvatar:{width:84,height:84,borderRadius:42,borderWidth:2,overflow:'hidden',alignItems:'center',justifyContent:'center'},
  profileAvatarImage:{width:'100%',height:'100%'},profileAvatarInitials:{fontSize:25,fontWeight:'900',color:C.blue},
  profilePhotoTitle:{fontSize:16,fontWeight:'800',color:C.navy},profilePhotoHelp:{fontSize:11,lineHeight:16,marginTop:3},
  profilePhotoActions:{flexDirection:'row',alignItems:'center',gap:8,marginTop:10,flexWrap:'wrap'},
  profilePhotoButton:{minHeight:38,borderRadius:10,backgroundColor:C.blue,paddingHorizontal:12,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7},
  profilePhotoButtonText:{fontSize:11,fontWeight:'900',color:'#fff'},profilePhotoRemove:{minHeight:38,borderRadius:10,borderWidth:1,borderColor:'#F5BFC4',paddingHorizontal:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},profilePhotoRemoveText:{fontSize:10.5,fontWeight:'900',color:C.red},
  profileFieldHelp:{fontSize:11,lineHeight:16,marginTop:5},profileChoiceWrap:{flexDirection:'row',flexWrap:'wrap',gap:7},profileChoice:{minHeight:34,borderWidth:1,borderRadius:17,paddingHorizontal:11,alignItems:'center',justifyContent:'center'},profileChoiceText:{fontSize:11,fontWeight:'700'},profileBioInput:{height:118,paddingTop:12,paddingBottom:12},
  profileSectionHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},profileProgressBadge:{width:58,height:58,borderRadius:29,backgroundColor:'#EAF2FF',borderWidth:5,borderColor:'#CFE0FF',alignItems:'center',justifyContent:'center'},profileProgressValue:{fontSize:14,fontWeight:'900',color:C.blue},profileProgressRow:{paddingTop:12},profileProgressName:{fontSize:12,fontWeight:'800',flex:1,paddingRight:10},profileProgressCount:{fontSize:11},profileProgressTrack:{height:7,borderRadius:5,backgroundColor:'#E7EDF5',overflow:'hidden',marginTop:7},profileProgressFill:{height:'100%',borderRadius:5,backgroundColor:C.blue},
  profileProjectRow:{minHeight:62,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:11},profileProjectIcon:{width:38,height:38,borderRadius:12,backgroundColor:'#EAF2FF',alignItems:'center',justifyContent:'center'},profileProjectTitle:{fontSize:13,fontWeight:'800'},
  emailValue:{fontSize:16,fontWeight:'700',color:C.navy,paddingVertical:12},

  welcome:{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:28,backgroundColor:'#fff'},
  welcomeBrand:{fontSize:29,fontWeight:'800',color:C.navy,marginTop:12},
  welcomeTag:{fontSize:14,color:C.muted,marginTop:8},
  startupWrap:{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:24},
  startupScene:{width:300,height:260,position:'relative'},
  startupCore:{position:'absolute',left:111,top:52,width:78,height:78,borderRadius:25,borderWidth:1,alignItems:'center',justifyContent:'center',shadowColor:'#2563EB',shadowOpacity:.16,shadowRadius:18,shadowOffset:{width:0,height:7},elevation:5},
  startupPulse:{position:'absolute',left:106,top:47,width:88,height:88,borderRadius:44,borderWidth:2},
  startupNode:{position:'absolute',width:76,minHeight:68,borderRadius:18,borderWidth:1,alignItems:'center',justifyContent:'center',paddingVertical:8,shadowColor:'#0A1D3D',shadowOpacity:.06,shadowRadius:9,shadowOffset:{width:0,height:3},elevation:2},
  startupNodeIcon:{width:36,height:34,borderRadius:11,alignItems:'center',justifyContent:'center'},
  startupNodeLabel:{fontSize:9.5,fontWeight:'800',marginTop:4},
  startupFlowDot:{position:'absolute',width:8,height:8,borderRadius:4,backgroundColor:C.green,shadowColor:C.green,shadowOpacity:.7,shadowRadius:5,elevation:3},
  startupTitle:{fontSize:21,fontWeight:'900',textAlign:'center',marginTop:8},
  startupSubtitle:{fontSize:13,textAlign:'center',marginTop:7},
  startupProgressTrack:{width:132,height:4,borderRadius:3,overflow:'hidden',marginTop:22},
  startupProgress:{width:58,height:4,borderRadius:3,backgroundColor:C.blue},
  registrationIdentity:{width:'100%',marginTop:24,borderRadius:18,borderWidth:1,padding:14,flexDirection:'row',alignItems:'center',gap:12},
  registrationIdentityIcon:{width:46,height:46,borderRadius:15,alignItems:'center',justifyContent:'center'},

  loginContent:{paddingHorizontal:28,paddingBottom:28,minHeight:'100%',backgroundColor:'#fff'},
  loginBack:{width:40,marginTop:4},
  loginBrand:{alignItems:'center',marginTop:8,marginBottom:38},
  loginLogoText:{fontSize:34,fontWeight:'800',color:C.navy,marginTop:8},
  loginTagline:{fontSize:13,color:C.muted,marginTop:5},
  loginTitle:{fontSize:24,fontWeight:'800',color:C.navy,marginBottom:14},
  forgotCompact:{color:C.teal,fontSize:14,fontWeight:'700',textAlign:'right',marginVertical:14},
  orCompact:{flexDirection:'row',alignItems:'center',gap:14,marginVertical:20},
  googleCompact:{height:50,borderWidth:1.1,borderColor:'#CBD3DE',borderRadius:12,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:15},
  loginFooter:{textAlign:'center',fontSize:14,color:C.muted,marginTop:34},

  notificationRow:{minHeight:64,borderTopWidth:1,borderTopColor:C.border,flexDirection:'row',alignItems:'center',gap:12},
  notificationIcon:{width:42,height:42,borderRadius:21,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},
});
