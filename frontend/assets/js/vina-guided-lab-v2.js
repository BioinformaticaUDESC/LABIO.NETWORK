
(function(){

"use strict";

const STORAGE_KEY =
    "labio.vina.guided.progress.v2";

const STEPS = [

    {
        id:1,
        phase:"ENTENDER O SISTEMA",
        title:"Origem dos dados",
        subtitle:"RCSB PDB · 1IEP"
    },

    {
        id:2,
        phase:"PREPARAR O EXPERIMENTO",
        title:"Preparar receptor",
        subtitle:"PDB → PDBQT"
    },

    {
        id:3,
        phase:"PREPARAR O EXPERIMENTO",
        title:"Preparar ligante",
        subtitle:"SDF → PDBQT"
    },

    {
        id:4,
        phase:"PREPARAR O EXPERIMENTO",
        title:"Definir grid",
        subtitle:"search space"
    },

    {
        id:5,
        phase:"EXECUTAR E INTERPRETAR",
        title:"Executar docking",
        subtitle:"AutoDock Vina"
    },

    {
        id:6,
        phase:"EXECUTAR E INTERPRETAR",
        title:"Ler resultados",
        subtitle:"poses + scores"
    },

    {
        id:7,
        phase:"EXECUTAR E INTERPRETAR",
        title:"Validar",
        subtitle:"redocking"
    }

];


const CSS = `

:host{

    --blue:#1764ff;
    --blue2:#edf4ff;
    --navy:#15233a;
    --text:#617188;
    --muted:#8693a5;
    --border:#dbe4ef;
    --soft:#f7f9fc;
    --green:#17845c;
    --green-soft:#eef9f4;
    --amber:#a36e00;
    --amber-soft:#fff8e8;
    --red:#c34848;

    display:block;

    width:100%;

    margin:
        22px 0 30px;

    color:var(--navy);

    font-family:
        Inter,
        ui-sans-serif,
        system-ui,
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;

}


*{
    box-sizing:border-box;
}


button,
input{
    font-family:inherit;
}


a{
    color:inherit;
}


/* ==========================================================
   SHELL
   ========================================================== */

.lab{

    overflow:hidden;

    border:1px solid var(--border);
    border-radius:21px;

    background:#fff;

}


/* ==========================================================
   INTRO
   ========================================================== */

.labHero{

    padding:
        34px 37px 31px;

    background:
        radial-gradient(
            circle at 90% 0%,
            rgba(23,100,255,.10),
            transparent 33%
        ),
        #fbfcff;

    border-bottom:
        1px solid var(--border);

}


.kicker{

    display:block;

    margin-bottom:8px;

    color:var(--blue);

    font-size:10px;
    font-weight:950;

    letter-spacing:.12em;

}


.labHero h2{

    max-width:850px;

    margin:0;

    color:var(--navy);

    font-size:
        clamp(
            27px,
            2.5vw,
            38px
        );

    line-height:1.05;

    letter-spacing:-.045em;

}


.labHero > p{

    max-width:880px;

    margin:
        13px 0 0;

    color:var(--text);

    font-size:14px;
    line-height:1.75;

}


/* ==========================================================
   SOURCE / PROVENANCE
   ========================================================== */

.sourcePanel{

    display:grid;

    grid-template-columns:
        1.15fr .85fr;

    gap:22px;

    margin-top:25px;

    padding:21px;

    border:1px solid #cddbf2;
    border-radius:15px;

    background:#fff;

}


.sourceIntro{

    display:flex;

    gap:14px;

}


.sourceIcon{

    width:44px;
    height:44px;

    flex:none;

    display:grid;
    place-items:center;

    border-radius:11px;

    background:var(--blue2);

    color:var(--blue);

    font-size:12px;
    font-weight:950;

}


.sourceIntro small{

    display:block;

    margin-bottom:5px;

    color:var(--blue);

    font-size:9px;
    font-weight:950;

    letter-spacing:.09em;

}


.sourceIntro h3{

    margin:0 0 7px;

    font-size:17px;

}


.sourceIntro p{

    max-width:680px;

    margin:0;

    color:var(--text);

    font-size:12px;
    line-height:1.65;

}


.sourceLink{

    display:inline-flex;

    margin-top:10px;

    color:var(--blue);

    font-size:10px;
    font-weight:850;

    text-decoration:none;

}


.sourceLink:hover{
    text-decoration:underline;
}


/* metadata */

.sourceMeta{

    display:grid;

    grid-template-columns:1fr 1fr;

    gap:7px;

}


.sourceMeta > div{

    padding:11px 12px;

    border:1px solid #e0e6ef;
    border-radius:9px;

    background:#fafbfe;

}


.sourceMeta small{

    display:block;

    color:#8a96a8;

    font-size:8px;
    font-weight:900;

    letter-spacing:.06em;

}


.sourceMeta strong{

    display:block;

    margin-top:5px;

    color:#3b4b63;

    font-size:11px;

}


/* ==========================================================
   EXPERIMENT MAP
   ========================================================== */

.experimentMap{

    margin-top:17px;

}


.experimentMap > small{

    display:block;

    margin-bottom:8px;

    color:#7e8c9f;

    font-size:9px;
    font-weight:900;

    letter-spacing:.08em;

}


.mapFlow{

    display:grid;

    grid-template-columns:
        1fr 25px
        1fr 25px
        1fr 25px
        1fr;

    align-items:stretch;

}


.mapFlow > div{

    min-height:92px;

    display:flex;
    flex-direction:column;

    padding:12px;

    border:1px solid #e0e6ef;
    border-radius:9px;

    background:#fff;

}


.mapFlow i{

    display:grid;
    place-items:center;

    color:#9da8b7;

    font-style:normal;

}


.mapFlow span{

    color:var(--blue);

    font-size:8px;
    font-weight:950;

}


.mapFlow strong{

    margin-top:auto;

    font-size:10px;

}


.mapFlow p{

    margin:3px 0 0;

    color:#8793a4;

    font-size:9px;
    line-height:1.4;

}


/* ==========================================================
   PROGRESS
   ========================================================== */

.progressArea{

    position:sticky;

    top:0;

    z-index:25;

    padding:
        17px 34px;

    border-bottom:
        1px solid var(--border);

    background:
        rgba(255,255,255,.97);

    backdrop-filter:
        blur(10px);

}


.progressHeader{

    display:flex;

    align-items:center;
    justify-content:space-between;

    gap:20px;

    margin-bottom:8px;

}


.progressHeader strong{

    font-size:11px;

}


.progressHeader span{

    color:var(--blue);

    font-size:11px;
    font-weight:900;

}


.progressTrack{

    height:8px;

    overflow:hidden;

    border-radius:999px;

    background:#edf1f5;

}


.progressFill{

    width:0%;

    height:100%;

    border-radius:inherit;

    background:
        linear-gradient(
            90deg,
            #1764ff,
            #4d82ff
        );

    transition:
        width .28s ease;

}


.progressNumbers{

    display:grid;

    grid-template-columns:
        repeat(7,1fr);

    gap:5px;

    margin-top:9px;

}


.progressNumbers div{

    display:flex;
    align-items:center;

    gap:5px;

    color:#909bab;

    font-size:8px;

}


.progressNumbers b{

    width:17px;
    height:17px;

    display:grid;
    place-items:center;

    border-radius:50%;

    background:#eef1f5;

    font-size:7px;

}


.progressNumbers .done{

    color:#315fa5;

}


.progressNumbers .done b{

    background:#e7f0ff;

    color:var(--blue);

}


/* ==========================================================
   BODY
   ========================================================== */

.labBody{

    display:grid;

    grid-template-columns:
        285px minmax(0,1fr);

    min-height:720px;

}


/* ==========================================================
   NAVIGATION
   ========================================================== */

.nav{

    padding:
        22px 18px;

    border-right:
        1px solid var(--border);

    background:#fafbfe;

}


.phaseTitle{

    margin:
        15px 8px 7px;

    color:#8491a3;

    font-size:8px;
    font-weight:950;

    letter-spacing:.09em;

}


.phaseTitle:first-child{
    margin-top:0;
}


.navButton{

    width:100%;

    display:grid;

    grid-template-columns:
        32px 1fr 17px;

    align-items:center;

    gap:8px;

    min-height:59px;

    margin-bottom:5px;

    padding:8px;

    border:1px solid transparent;
    border-radius:9px;

    background:transparent;

    cursor:pointer;

    text-align:left;

}


.navButton:hover{

    border-color:#dde4ed;

    background:#fff;

}


.navButton.active{

    border-color:#bdd2f6;

    background:#fff;

    box-shadow:
        0 5px 16px
        rgba(29,61,111,.05);

}


.navButton.done{

    background:#f0f6ff;

}


.navNum{

    width:31px;
    height:31px;

    display:grid;
    place-items:center;

    border-radius:8px;

    background:#edf3ff;

    color:var(--blue);

    font-size:9px;
    font-weight:950;

}


.navButton strong{

    display:block;

    color:#46556b;

    font-size:10px;

}


.navButton small{

    display:block;

    margin-top:2px;

    color:#8995a6;

    font-size:8px;

}


.navCheck{

    color:#b2bbc8;

    font-size:12px;

}


.navButton.done
.navCheck{

    color:var(--green);

}


.reset{

    width:100%;

    margin-top:18px;

    padding:9px;

    border:1px solid #dae2ec;
    border-radius:8px;

    background:#fff;

    color:#748196;

    cursor:pointer;

    font-size:9px;
    font-weight:850;

}


/* ==========================================================
   STEP CONTENT
   ========================================================== */

.content{

    min-width:0;

    padding:
        29px 34px 40px;

}


.step{

    display:none;

}


.step.active{

    display:block;

}


.stepLabel{

    display:block;

    margin-bottom:6px;

    color:var(--blue);

    font-size:9px;
    font-weight:950;

    letter-spacing:.10em;

}


.step h3{

    max-width:900px;

    margin:0;

    color:var(--navy);

    font-size:24px;

    line-height:1.1;

    letter-spacing:-.035em;

}


.stepLead{

    max-width:880px;

    margin:
        10px 0 19px;

    color:var(--text);

    font-size:13px;
    line-height:1.72;

}


/* ==========================================================
   DIDACTIC SECTIONS
   ========================================================== */

.lessonBlock{

    margin-top:12px;

    padding:17px 18px;

    border:1px solid #e0e6ee;
    border-radius:11px;

    background:#fafbfe;

}


.lessonBlock.blue{

    border-color:#cbdaf4;

    background:#f3f7ff;

}


.lessonBlock.amber{

    border-color:#eadbb9;

    background:#fff9ec;

}


.lessonBlock small{

    display:block;

    margin-bottom:5px;

    color:var(--blue);

    font-size:8px;
    font-weight:950;

    letter-spacing:.07em;

}


.lessonBlock.amber small{

    color:var(--amber);

}


.lessonBlock h4{

    margin:0 0 6px;

    font-size:13px;

}


.lessonBlock p{

    max-width:900px;

    margin:0;

    color:#68788e;

    font-size:11px;
    line-height:1.65;

}


/* ==========================================================
   BEFORE / AFTER
   ========================================================== */

.ioGrid{

    display:grid;

    grid-template-columns:1fr 1fr;

    gap:8px;

    margin-top:12px;

}


.ioCard{

    padding:14px;

    border:1px solid #dfe5ed;
    border-radius:10px;

    background:#fff;

}


.ioCard small{

    display:block;

    color:#8290a3;

    font-size:8px;
    font-weight:950;

}


.ioCard strong{

    display:block;

    margin:
        10px 0 4px;

    color:#405069;

    font-size:11px;

}


.ioCard p{

    margin:0;

    color:#7c899b;

    font-size:10px;
    line-height:1.5;

}


/* ==========================================================
   CODE
   ========================================================== */

.command{

    overflow:hidden;

    margin-top:13px;

    border-radius:11px;

    background:#111a29;

}


.commandTop{

    display:flex;

    align-items:center;
    justify-content:space-between;

    gap:15px;

    padding:
        9px 12px;

    background:#182337;

}


.commandTop span{

    color:#8798b5;

    font-size:8px;
    font-weight:900;

}


.copy{

    padding:5px 8px;

    border:1px solid #35455f;
    border-radius:6px;

    background:#1d2b42;

    color:#c1cce0;

    cursor:pointer;

    font-size:8px;

}


.command pre{

    margin:0;

    overflow:auto;

    padding:16px;

    color:#dce5f1;

    font-family:
        ui-monospace,
        SFMono-Regular,
        Menlo,
        Consolas,
        monospace;

    font-size:11px;
    line-height:1.7;

}


/* ==========================================================
   PARAM EXPLANATION
   ========================================================== */

.paramGrid{

    display:grid;

    grid-template-columns:
        repeat(3,1fr);

    gap:7px;

    margin-top:9px;

}


.paramGrid > div{

    padding:10px;

    border:1px solid #e0e6ef;
    border-radius:8px;

    background:#fafbfe;

}


.paramGrid code{

    color:var(--blue);

    font-size:9px;
    font-weight:900;

}


.paramGrid strong{

    display:block;

    margin:
        9px 0 3px;

    font-size:9px;

}


.paramGrid p{

    margin:0;

    color:#7d899a;

    font-size:8px;
    line-height:1.45;

}


/* ==========================================================
   ACTION
   ========================================================== */

.action{

    display:flex;

    align-items:center;

    gap:9px;

    margin-top:17px;

}


.primary{

    min-height:39px;

    padding:
        0 14px;

    border:1px solid var(--blue);
    border-radius:8px;

    background:var(--blue);

    color:#fff;

    cursor:pointer;

    font-size:10px;
    font-weight:900;

}


.primary:hover{
    background:#0e56df;
}


.secondary{

    min-height:39px;

    padding:
        0 14px;

    border:1px solid #ccd9ef;
    border-radius:8px;

    background:#f5f8ff;

    color:var(--blue);

    cursor:pointer;

    font-size:10px;
    font-weight:900;

}


.actionText{

    color:#8a96a7;

    font-size:9px;

}


/* ==========================================================
   DOCKING SIM
   ========================================================== */

.simulation{

    overflow:hidden;

    margin-top:14px;

    border:1px solid #dce4ef;
    border-radius:12px;

}


.stage{

    position:relative;

    height:300px;

    overflow:hidden;

    background:
        radial-gradient(
            circle at 40% 48%,
            #f3f7ff,
            #fff 68%
        );

}


.stageProtein{

    position:absolute;

    left:4%;
    top:4%;

    width:68%;
    height:92%;

    object-fit:contain;

}


.stageLigand{

    position:absolute;

    right:8%;
    top:36%;

    width:145px;
    height:105px;

    object-fit:contain;

    padding:6px;

    border:1px solid #dae3ef;
    border-radius:10px;

    background:#fff;

    box-shadow:
        0 10px 25px
        rgba(39,60,97,.10);

}


.simulation.running
.stageLigand{

    animation:
        dockMove 3.3s
        cubic-bezier(.45,0,.2,1)
        forwards;

}


@keyframes dockMove{

    0%{
        transform:
            translate(0,0)
            scale(1);
    }

    45%{
        transform:
            translate(-125px,-5px)
            scale(.85);
    }

    75%{
        transform:
            translate(-230px,8px)
            scale(.66);
    }

    100%{
        transform:
            translate(-300px,13px)
            scale(.52);
        opacity:.24;
    }

}


.pocket{

    position:absolute;

    left:44%;
    top:49%;

    width:76px;
    height:76px;

    border:2px dashed #5d8fee;
    border-radius:50%;

    transform:
        translate(-50%,-50%);

    opacity:.65;

}


.simulation.running
.pocket{

    animation:
        pocketPulse .8s
        infinite alternate;

}


@keyframes pocketPulse{

    to{
        transform:
            translate(-50%,-50%)
            scale(1.13);

        opacity:.3;
    }

}


.stageStatus{

    position:absolute;

    left:13px;
    bottom:12px;

    padding:
        6px 9px;

    border:1px solid #dae3ef;
    border-radius:7px;

    background:rgba(255,255,255,.94);

    color:#637188;

    font-size:9px;
    font-weight:850;

}


.terminal{

    min-height:182px;

    padding:16px;

    border-top:
        1px solid #26354c;

    background:#111a29;

    color:#cfdae8;

    font-family:
        ui-monospace,
        SFMono-Regular,
        Menlo,
        Consolas,
        monospace;

    font-size:10px;
    line-height:1.65;

    white-space:pre-wrap;

}


/* ==========================================================
   RESULT TABLE
   ========================================================== */

.resultTable{

    overflow:hidden;

    margin-top:13px;

    border:1px solid #dce4ef;
    border-radius:10px;

}


.resultRow{

    display:grid;

    grid-template-columns:
        60px 130px 120px 1fr;

    align-items:center;

    min-height:42px;

    border-bottom:
        1px solid #e6ebf1;

}


.resultRow:last-child{
    border-bottom:0;
}


.resultRow span{

    padding:
        8px 11px;

    color:#67758b;

    font-size:9px;

}


.resultRow.head{

    background:#f3f6fa;

}


.resultRow.head span{

    font-size:8px;
    font-weight:950;

}


.resultRow.best{

    background:#edf4ff;

}


.resultRow.best span{

    color:#28558e;

    font-weight:850;

}


/* ==========================================================
   COMPLETION
   ========================================================== */

.finished{

    display:none;

    margin-top:17px;

    padding:18px;

    border:1px solid #c7e6d8;
    border-radius:11px;

    background:var(--green-soft);

}


.finished.show{

    display:flex;

    align-items:center;

    gap:12px;

}


.finishedIcon{

    width:40px;
    height:40px;

    flex:none;

    display:grid;
    place-items:center;

    border-radius:50%;

    background:var(--green);

    color:#fff;

    font-weight:950;

}


.finished small{

    color:var(--green);

    font-size:8px;
    font-weight:950;

}


.finished h4{

    margin:
        3px 0;

    font-size:13px;

}


.finished p{

    margin:0;

    color:#687a70;

    font-size:10px;

}


/* ==========================================================
   TOAST
   ========================================================== */

.toast{

    position:fixed;

    left:50%;
    bottom:24px;

    z-index:100;

    max-width:560px;

    padding:
        11px 14px;

    border:1px solid #344158;
    border-radius:9px;

    background:#152033;

    color:#fff;

    box-shadow:
        0 16px 42px
        rgba(15,27,47,.25);

    font-size:10px;

    transform:
        translate(-50%,18px);

    opacity:0;

    pointer-events:none;

    transition:.18s;

}


.toast.show{

    opacity:1;

    transform:
        translate(-50%,0);

}


.toast.warning{

    border-color:#896b31;

}


/* ==========================================================
   RESPONSIVE
   ========================================================== */

@media(max-width:950px){

    .sourcePanel{
        grid-template-columns:1fr;
    }

    .labBody{
        grid-template-columns:1fr;
    }

    .nav{
        border-right:0;
        border-bottom:1px solid var(--border);
    }

    .progressNumbers{
        display:none;
    }

}


@media(max-width:700px){

    .labHero,
    .content{
        padding-left:21px;
        padding-right:21px;
    }

    .sourceMeta,
    .ioGrid,
    .paramGrid{
        grid-template-columns:1fr;
    }

    .mapFlow{
        grid-template-columns:1fr;
        gap:6px;
    }

    .mapFlow i{
        display:none;
    }

    .resultRow{
        grid-template-columns:
            50px 1fr 1fr;
    }

    .resultRow span:last-child{
        display:none;
    }

}




/* LABIO_GUIDED_VISUAL_V3_START */


/* ==========================================================
   VISUAL V3
   Mais editorial / científico
   Menos neon / menos aparência de painel de IA
   ========================================================== */

:host{

    --blue:#315f98;
    --blue2:#f3f6fa;

    --navy:#17263b;
    --text:#586b83;
    --muted:#7f8da0;

    --border:#d7e0eb;
    --soft:#f8fafc;

    --green:#39785d;
    --green-soft:#f2f8f5;

    --amber:#8a681d;
    --amber-soft:#fbf8f0;

}


/* ==========================================================
   HERO
   ========================================================== */

.labHero{

    padding:
        42px 45px 38px;

    background:#fbfcfd;

}


.kicker{

    margin-bottom:11px;

    color:#456c9d;

    font-size:12px;

    letter-spacing:.085em;

}


.labHero h2{

    max-width:930px;

    font-size:
        clamp(
            34px,
            3vw,
            46px
        );

    line-height:1.06;

}


.labHero > p{

    max-width:970px;

    margin-top:17px;

    color:#596b81;

    font-size:16px;
    line-height:1.78;

}


/* ==========================================================
   ORIGEM DA ESTRUTURA
   ========================================================== */

.sourcePanel{

    gap:28px;

    margin-top:31px;

    padding:25px;

    border-color:#d7e0eb;

    background:#fff;

}


.sourceIntro{

    gap:16px;

}


/*
  PDB deixa de parecer ícone neon.
  Agora funciona como um pequeno selo editorial.
*/

.sourceIcon{

    width:auto;
    height:32px;

    padding:0 10px;

    border:
        1px solid #ccd6e2;

    border-radius:6px;

    background:#fff;

    color:#65758a;

    font-size:10px;
    font-weight:850;

}


.sourceIntro small{

    margin-bottom:7px;

    color:#456c9d;

    font-size:10px;

}


.sourceIntro h3{

    margin-bottom:9px;

    font-size:20px;

}


.sourceIntro p{

    font-size:14px;
    line-height:1.7;

}


.sourceLink{

    margin-top:12px;

    color:#315f98;

    font-size:12px;

}


/* METADADOS */

.sourceMeta{

    gap:9px;

}


.sourceMeta > div{

    padding:14px;

    border-radius:8px;

    background:#fafbfc;

}


.sourceMeta small{

    font-size:9px;

}


.sourceMeta strong{

    margin-top:7px;

    font-size:13px;

}


/* ==========================================================
   MAPA DO EXPERIMENTO
   ========================================================== */

.experimentMap{

    margin-top:22px;

}


.experimentMap > small{

    margin-bottom:11px;

    font-size:10px;

}


.mapFlow{

    grid-template-columns:
        1fr 28px
        1fr 28px
        1fr 28px
        1fr;

}


.mapFlow > div{

    min-height:108px;

    padding:15px;

    border-radius:8px;

    background:#fff;

}


.mapFlow span{

    color:#607897;

    font-size:9px;

}


.mapFlow strong{

    font-size:12px;

}


.mapFlow p{

    margin-top:5px;

    font-size:10px;
    line-height:1.5;

}


.mapFlow i{

    color:#a9b1bc;

}


/* ==========================================================
   PROGRESSO
   ========================================================== */

.progressArea{

    padding:
        20px 40px;

}


.progressHeader{

    margin-bottom:11px;

}


.progressHeader strong{

    font-size:14px;

}


.progressHeader span{

    color:#315f98;

    font-size:14px;

}


.progressTrack{

    height:7px;

    background:#edf0f4;

}


.progressFill{

    /*
      Sai o gradiente neon.
    */

    background:#4c709d;

}


.progressNumbers{

    margin-top:11px;

}


.progressNumbers div{

    gap:6px;

    color:#7c899a;

    font-size:9px;

}


.progressNumbers b{

    width:20px;
    height:20px;

    border:
        1px solid #d7dfe8;

    background:#fff;

    color:#738196;

    font-size:8px;

}


.progressNumbers .done{

    color:#48627f;

}


.progressNumbers .done b{

    border-color:#bfcddd;

    background:#f4f7fa;

    color:#315f98;

}


/* ==========================================================
   NAVEGAÇÃO
   ========================================================== */

.nav{

    padding:
        26px 21px;

    background:#fafbfc;

}


.phaseTitle{

    margin:
        19px 9px 9px;

    color:#748196;

    font-size:9px;

    letter-spacing:.075em;

}


.navButton{

    min-height:68px;

    margin-bottom:7px;

    padding:10px;

    border-radius:8px;

}


.navButton.active{

    border-color:#c8d5e4;

    box-shadow:none;

}


.navButton.done{

    background:#f5f8fa;

}


/*
  Número agora é marcador discreto,
  não um ícone azul luminoso.
*/

.navNum{

    width:32px;
    height:32px;

    border:
        1px solid #ced8e4;

    border-radius:7px;

    background:#fff;

    color:#536c89;

    font-size:10px;

}


.navButton strong{

    font-size:12px;

}


.navButton small{

    margin-top:4px;

    font-size:10px;

}


.navCheck{

    color:#a2acb9;

}


.navButton.done
.navCheck{

    color:#39785d;

}


.reset{

    margin-top:21px;

    padding:11px;

    font-size:10px;

}


/* ==========================================================
   CONTEÚDO DAS ETAPAS
   ========================================================== */

.content{

    padding:
        38px 44px 48px;

}


.stepLabel{

    margin-bottom:9px;

    color:#456c9d;

    font-size:11px;

}


.step h3{

    max-width:930px;

    font-size:
        clamp(
            27px,
            2.3vw,
            34px
        );

    line-height:1.12;

}


.stepLead{

    max-width:930px;

    margin:
        14px 0 24px;

    color:#596b82;

    font-size:15px;
    line-height:1.78;

}


/* ==========================================================
   BLOCOS DIDÁTICOS
   ========================================================== */

.lessonBlock{

    margin-top:16px;

    padding:
        20px 22px;

    border-radius:10px;

    background:#fbfcfd;

}


.lessonBlock.blue{

    border-color:#cedae8;

    background:#f6f8fb;

}


.lessonBlock.amber{

    border-color:#e2dac8;

    background:#fbf9f3;

}


.lessonBlock small{

    margin-bottom:7px;

    color:#456c9d;

    font-size:10px;

}


.lessonBlock.amber small{

    color:#80672e;

}


.lessonBlock h4{

    margin-bottom:8px;

    font-size:16px;
    line-height:1.35;

}


.lessonBlock p{

    max-width:930px;

    font-size:13px;
    line-height:1.72;

}


/* ==========================================================
   INPUT / OUTPUT
   ========================================================== */

.ioGrid{

    gap:10px;

    margin-top:16px;

}


.ioCard{

    padding:18px;

    border-radius:9px;

}


.ioCard small{

    font-size:9px;

}


.ioCard strong{

    margin:
        13px 0 6px;

    font-size:14px;

}


.ioCard p{

    font-size:12px;
    line-height:1.6;

}


/* ==========================================================
   CÓDIGO
   ========================================================== */

.command{

    margin-top:17px;

    border-radius:10px;

}


.commandTop{

    padding:
        11px 14px;

}


.commandTop span{

    font-size:10px;

}


.copy{

    padding:
        7px 10px;

    font-size:9px;

}


.command pre{

    padding:20px;

    font-size:13px;
    line-height:1.7;

}


/* ==========================================================
   PARÂMETROS
   ========================================================== */

.paramGrid{

    gap:9px;

    margin-top:11px;

}


.paramGrid > div{

    padding:13px;

}


.paramGrid code{

    font-size:11px;

}


.paramGrid strong{

    margin:
        11px 0 4px;

    font-size:11px;

}


.paramGrid p{

    font-size:10px;
    line-height:1.5;

}


/* ==========================================================
   AÇÕES
   ========================================================== */

.action{

    margin-top:21px;

}


.primary,
.secondary{

    min-height:43px;

    padding:
        0 17px;

    border-radius:7px;

    font-size:12px;

}


.primary{

    /*
      Azul mais sóbrio.
    */

    border-color:#315f98;

    background:#315f98;

}


.primary:hover{

    background:#294f80;

}


.secondary{

    border-color:#cad5e2;

    background:#f8fafc;

    color:#315f98;

}


.actionText{

    font-size:11px;

}


/* ==========================================================
   SIMULAÇÃO
   ========================================================== */

.stage{

    height:330px;

    background:#fbfcfd;

}


.stageLigand{

    border-radius:8px;

    box-shadow:
        0 7px 18px
        rgba(42,59,84,.08);

}


.pocket{

    border-color:#8299b6;

    opacity:.55;

}


.stageStatus{

    padding:
        8px 11px;

    font-size:11px;

}


.terminal{

    min-height:200px;

    padding:19px;

    font-size:12px;
    line-height:1.72;

}


/* ==========================================================
   RESULTADOS
   ========================================================== */

.resultRow{

    min-height:49px;

}


.resultRow span{

    padding:
        10px 13px;

    font-size:11px;

}


.resultRow.head span{

    font-size:9px;

}


.resultRow.best{

    /*
      Destaque mais discreto.
    */

    background:#f2f5f8;

}


.resultRow.best span{

    color:#31526f;

}


/* ==========================================================
   FINALIZAÇÃO
   ========================================================== */

.finished{

    padding:21px;

    background:#f4f8f6;

}


.finishedIcon{

    /*
      sem círculo luminoso.
    */

    width:34px;
    height:34px;

    border:
        1px solid #a7c8b7;

    background:#fff;

    color:#39785d;

}


.finished small{

    font-size:9px;

}


.finished h4{

    margin:
        5px 0;

    font-size:15px;

}


.finished p{

    font-size:11px;
    line-height:1.55;

}


/* ==========================================================
   TOAST
   ========================================================== */

.toast{

    padding:
        13px 16px;

    font-size:12px;

}


/* ==========================================================
   RESPONSIVO
   ========================================================== */

@media(max-width:700px){

    .labHero{

        padding:
            30px 23px;

    }


    .labHero h2{

        font-size:32px;

    }


    .labHero > p{

        font-size:15px;

    }


    .content{

        padding:
            29px 23px 38px;

    }


    .step h3{

        font-size:27px;

    }


    .stepLead{

        font-size:14px;

    }


    .lessonBlock h4{

        font-size:15px;

    }


    .lessonBlock p{

        font-size:12px;

    }


    .command pre{

        font-size:12px;

    }

}


/* LABIO_GUIDED_VISUAL_V3_END */




/* LABIO_REAL_3D_CSS_START */


/* ==========================================================
   REAL MOLECULAR VIEW
   ========================================================== */

.real3DStage{

    position:relative;

    width:100%;
    height:360px;

    overflow:hidden;

    background:
        linear-gradient(
            180deg,
            #ffffff,
            #fafbfc
        );

}


.real3DViewer{

    position:absolute;

    inset:0;

    width:100%;
    height:100%;

}


.real3DViewer canvas{

    outline:none !important;

}


.real3DToolbar{

    position:absolute;

    top:12px;
    left:12px;
    right:12px;

    z-index:8;

    display:flex;
    align-items:center;
    justify-content:space-between;

    gap:10px;

    pointer-events:none;

}


.real3DGroup{

    display:flex;
    align-items:center;

    gap:5px;

    padding:4px;

    border:1px solid #d8e0e9;
    border-radius:8px;

    background:rgba(255,255,255,.91);

    backdrop-filter:blur(7px);

    pointer-events:auto;

}


.real3DTool{

    min-height:31px;

    padding:0 10px;

    border:0;
    border-radius:6px;

    background:transparent;

    color:#5c6b7f;

    cursor:pointer;

    font-size:10px;
    font-weight:800;

}


.real3DTool:hover{

    background:#f1f4f7;

}


.real3DTool.active{

    background:#e9eef4;

    color:#294c70;

}


.real3DBadge{

    display:flex;
    align-items:center;

    gap:6px;

    min-height:31px;

    padding:0 10px;

    color:#657386;

    font-size:9px;
    font-weight:850;

}


.real3DBadge i{

    width:6px;
    height:6px;

    border-radius:50%;

    background:#6f8195;

}


.real3DLoading{

    position:absolute;

    inset:0;

    z-index:5;

    display:flex;
    align-items:center;
    justify-content:center;

    background:#fff;

    color:#69778a;

    font-size:11px;
    font-weight:800;

}


.real3DLoading.hidden{

    display:none;

}


.real3DFallback{

    position:absolute;

    inset:35px;

    width:
        calc(100% - 70px);

    height:
        calc(100% - 70px);

    object-fit:contain;

    display:none;

}


.real3DNote{

    display:flex;

    gap:10px;

    align-items:flex-start;

    padding:13px 15px;

    border-top:1px solid #dfe5ec;

    background:#fafbfc;

}


.real3DNote strong{

    display:block;

    margin-bottom:3px;

    color:#3f4f64;

    font-size:11px;

}


.real3DNote p{

    margin:0;

    color:#718094;

    font-size:10px;
    line-height:1.55;

}


.real3DNote span{

    width:22px;
    height:22px;

    flex:none;

    display:grid;
    place-items:center;

    border:1px solid #cad4df;
    border-radius:50%;

    color:#617287;

    font-size:9px;
    font-weight:900;

}


/* remover a antiga animação falsa se houver */

.stageProtein,
.stageLigand,
.pocket{

    display:none !important;

}


/* imagens transparentes */

img[src*="bcr_abl_imatinib_1iep_transparent.png"],
img[src*="imatinib_structure_transparent.png"]{

    background:transparent !important;

}


@media(max-width:700px){

    .real3DStage{

        height:285px;

    }


    .real3DToolbar{

        align-items:flex-start;

    }


    .real3DGroup{

        flex-wrap:wrap;

    }

}


/* LABIO_REAL_3D_CSS_END */

`;


/* ==========================================================
   STEP CONTENT
   ========================================================== */

function stepOne(){

return `

<section class="step" data-step-pane="1">

    <span class="stepLabel">
        ETAPA 01 · ORIGEM DOS DADOS
    </span>

    <h3>
        De onde vem a estrutura 1IEP?
    </h3>

    <p class="stepLead">
        Antes de preparar qualquer molécula, precisamos saber
        exatamente o que estamos usando. A estrutura
        <strong>1IEP</strong> não foi “criada pelo Vina”:
        ela é uma estrutura experimental depositada no
        Protein Data Bank.
    </p>


    <div class="lessonBlock blue">

        <small>
            O QUE É O PDB?
        </small>

        <h4>
            Protein Data Bank é um arquivo internacional
            de estruturas tridimensionais.
        </h4>

        <p>
            Pesquisadores depositam estruturas experimentais
            de proteínas, ácidos nucleicos e complexos.
            Cada entrada recebe um identificador único.
            Neste caso, o identificador é <strong>1IEP</strong>.
        </p>

    </div>


    <div class="ioGrid">

        <div class="ioCard">

            <small>
                ESTRUTURA
            </small>

            <strong>
                c-Abl + STI-571
            </strong>

            <p>
                Domínio quinase da proteína c-Abl
                complexado com imatinib.
            </p>

        </div>


        <div class="ioCard">

            <small>
                COMO FOI OBTIDA?
            </small>

            <strong>
                Difração de raios X · 2,10 Å
            </strong>

            <p>
                Portanto, usamos uma referência
                estrutural experimental.
            </p>

        </div>

    </div>


    <div class="lessonBlock">

        <small>
            POR QUE 1IEP É ÚTIL PARA APRENDER DOCKING?
        </small>

        <h4>
            Porque já sabemos onde o imatinib foi observado.
        </h4>

        <p>
            Isso permite fazer um <strong>redocking</strong>:
            retiramos conceitualmente o ligante de sua posição,
            executamos o docking e depois verificamos se o
            protocolo consegue recuperar uma pose compatível
            com a estrutura experimental.
        </p>

    </div>


    <div class="command">

        <div class="commandTop">

            <span>
                EXEMPLO · BAIXAR A ESTRUTURA ORIGINAL
            </span>

            <button class="copy"
                    data-copy-target="pdb-download">
                Copiar
            </button>

        </div>

        <pre id="pdb-download">curl -L https://files.rcsb.org/download/1IEP.pdb \
  -o 1IEP.pdb</pre>

    </div>


    <div class="lessonBlock amber">

        <small>
            IMPORTANTE
        </small>

        <h4>
            1IEP.pdb não é ainda o receptor final do docking.
        </h4>

        <p>
            O arquivo experimental contém o complexo.
            O tutorial oficial do Vina utiliza arquivos
            derivados e preparados, como
            <strong>1iep_receptorH.pdb</strong> e
            <strong>1iep_ligand.sdf</strong>.
            Separar e preparar esses componentes faz parte
            do método.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                data-complete-step="1">

            Entendi a origem dos dados

        </button>

        <span class="actionText">
            +14% do exercício
        </span>

    </div>

</section>

`;

}


function stepTwo(){

return `

<section class="step" data-step-pane="2">

    <span class="stepLabel">
        ETAPA 02 · PREPARAÇÃO DO RECEPTOR
    </span>

    <h3>
        Como passamos da estrutura experimental
        para o receptor do Vina?
    </h3>

    <p class="stepLead">
        Agora tratamos a proteína como uma entrada
        computacional. Esta etapa existe para transformar
        as coordenadas estruturais em uma representação
        apropriada ao docking.
    </p>


    <div class="lessonBlock blue">

        <small>
            PRIMEIRO: O QUE É O RECEPTOR?
        </small>

        <h4>
            É a macromolécula que fornece o ambiente
            estrutural do sítio de ligação.
        </h4>

        <p>
            Neste exemplo é o domínio quinase de c-Abl.
            No protocolo básico do Vina, ele é tratado
            predominantemente como rígido durante a busca.
        </p>

    </div>


    <div class="lessonBlock">

        <small>
            POR QUE NÃO USAR SIMPLESMENTE O PDB ORIGINAL?
        </small>

        <h4>
            Porque uma estrutura experimental precisa
            ser avaliada antes do cálculo.
        </h4>

        <p>
            Águas, ligantes cristalográficos, íons,
            cofatores, resíduos incompletos e hidrogênios
            precisam ser considerados de acordo com a
            pergunta científica.
        </p>

    </div>


    <div class="ioGrid">

        <div class="ioCard">

            <small>
                ENTRA
            </small>

            <strong>
                1iep_receptorH.pdb
            </strong>

            <p>
                Coordenadas do receptor com
                hidrogênios preparados.
            </p>

        </div>


        <div class="ioCard">

            <small>
                SAI
            </small>

            <strong>
                1iep_receptor.pdbqt
            </strong>

            <p>
                Receptor preparado para
                AutoDock Vina.
            </p>

        </div>

    </div>


    <div class="command">

        <div class="commandTop">

            <span>
                MEEKO · PREPARAR RECEPTOR
            </span>

            <button class="copy"
                    data-copy-target="cmd-rec">
                Copiar
            </button>

        </div>

        <pre id="cmd-rec">mk_prepare_receptor.py \
  -i 1iep_receptorH.pdb \
  -o 1iep_receptor \
  -p -v \
  --box_size 20 20 20 \
  --box_center 15.190 53.903 16.917</pre>

    </div>


    <div class="paramGrid">

        <div>
            <code>-i</code>
            <strong>Input</strong>
            <p>
                arquivo do receptor
            </p>
        </div>

        <div>
            <code>-p</code>
            <strong>PDBQT</strong>
            <p>
                gera receptor preparado
            </p>
        </div>

        <div>
            <code>-v</code>
            <strong>Box files</strong>
            <p>
                gera arquivos da caixa
            </p>
        </div>

    </div>


    <div class="lessonBlock amber">

        <small>
            O QUE CONFERIR?
        </small>

        <h4>
            Um comando sem erro não garante um receptor correto.
        </h4>

        <p>
            Confira estrutura, resíduos relevantes,
            hidrogênios, componentes removidos e se o
            receptor corresponde ao sistema que você pretende
            estudar.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                data-complete-step="2">

            Receptor preparado

        </button>

    </div>

</section>

`;

}


function stepThree(){

return `

<section class="step" data-step-pane="3">

    <span class="stepLabel">
        ETAPA 03 · PREPARAÇÃO DO LIGANTE
    </span>

    <h3>
        Por que o imatinib também precisa
        ser preparado?
    </h3>

    <p class="stepLead">
        Uma pequena molécula contém informação química
        que não pode ser reduzida apenas às coordenadas
        dos átomos.
    </p>


    <div class="lessonBlock blue">

        <small>
            POR QUE USAMOS SDF?
        </small>

        <h4>
            Porque precisamos preservar conectividade
            e representação química.
        </h4>

        <p>
            O Meeko recomenda SDF para pequenas moléculas.
            O input deve possuir geometria tridimensional
            e hidrogênios apropriados antes da preparação.
        </p>

    </div>


    <div class="ioGrid">

        <div class="ioCard">

            <small>
                ENTRA
            </small>

            <strong>
                1iep_ligand.sdf
            </strong>

            <p>
                Imatinib em formato molecular
                apropriado para preparação.
            </p>

        </div>

        <div class="ioCard">

            <small>
                SAI
            </small>

            <strong>
                1iep_ligand.pdbqt
            </strong>

            <p>
                Ligante parametrizado para
                a busca do Vina.
            </p>

        </div>

    </div>


    <div class="command">

        <div class="commandTop">

            <span>
                MEEKO · PREPARAR LIGANTE
            </span>

            <button class="copy"
                    data-copy-target="cmd-lig">
                Copiar
            </button>

        </div>

        <pre id="cmd-lig">mk_prepare_ligand.py \
  -i 1iep_ligand.sdf \
  -o 1iep_ligand.pdbqt</pre>

    </div>


    <div class="lessonBlock amber">

        <small>
            POR QUE PROTONAÇÃO IMPORTA?
        </small>

        <h4>
            Porque muda a química que o algoritmo enxerga.
        </h4>

        <p>
            Hidrogênios, cargas formais e grupos capazes
            de doar ou aceitar interações podem alterar
            significativamente o resultado.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                data-complete-step="3">

            Ligante preparado

        </button>

    </div>

</section>

`;

}


function stepFour(){

return `

<section class="step" data-step-pane="4">

    <span class="stepLabel">
        ETAPA 04 · SEARCH SPACE
    </span>

    <h3>
        Onde o Vina deve procurar?
    </h3>

    <p class="stepLead">
        O Vina não vasculha automaticamente toda a proteína.
        Precisamos definir um volume tridimensional
        no qual a busca acontecerá.
    </p>


    <div class="lessonBlock blue">

        <small>
            POR QUE EXISTE UMA GRID BOX?
        </small>

        <h4>
            Porque limitar o espaço torna a pergunta
            computacional explícita.
        </h4>

        <p>
            No redocking sabemos onde o ligante
            cristalográfico estava. Por isso podemos
            centrar a caixa naquela região.
        </p>

    </div>


    <div class="ioGrid">

        <div class="ioCard">

            <small>
                CENTER
            </small>

            <strong>
                15.190 · 53.903 · 16.917
            </strong>

            <p>
                posição do centro da caixa
                nos eixos X, Y e Z
            </p>

        </div>

        <div class="ioCard">

            <small>
                SIZE
            </small>

            <strong>
                20 × 20 × 20 Å
            </strong>

            <p>
                extensão tridimensional
                pesquisada
            </p>

        </div>

    </div>


    <div class="command">

        <div class="commandTop">
            <span>
                1iep_receptor.box.txt
            </span>
        </div>

        <pre>center_x = 15.190
center_y = 53.903
center_z = 16.917

size_x = 20.0
size_y = 20.0
size_z = 20.0</pre>

    </div>


    <div class="lessonBlock amber">

        <small>
            ERRO COMUM
        </small>

        <h4>
            Uma caixa errada pode invalidar
            todo o experimento.
        </h4>

        <p>
            Se o pocket correto estiver fora do espaço
            pesquisado, aumentar exhaustiveness não resolverá
            o problema: o algoritmo simplesmente não está
            procurando no local adequado.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                data-complete-step="4">

            Grid definida

        </button>

    </div>

</section>

`;

}


function stepFive(){

return `

<section class="step" data-step-pane="5">

    <span class="stepLabel">
        ETAPA 05 · EXECUÇÃO
    </span>

    <h3>
        Agora o Vina pode executar a busca
    </h3>

    <p class="stepLead">
        Receptor, ligante e região de busca já estão
        definidos. Neste ponto o algoritmo explora
        combinações de posição, orientação e conformação.
    </p>


    <div class="lessonBlock blue">

        <small>
            O QUE ACONTECE COMPUTACIONALMENTE?
        </small>

        <h4>
            O ligante é explorado em múltiplas poses.
        </h4>

        <p>
            A busca gera soluções candidatas,
            otimiza essas soluções e utiliza uma função
            de scoring para ordená-las.
        </p>

    </div>


    <div class="command">

        <div class="commandTop">

            <span>
                AUTODOCK VINA
            </span>

            <button class="copy"
                    data-copy-target="cmd-vina">

                Copiar

            </button>

        </div>

        <pre id="cmd-vina">vina \
  --receptor 1iep_receptor.pdbqt \
  --ligand 1iep_ligand.pdbqt \
  --config 1iep_receptor.box.txt \
  --exhaustiveness 32 \
  --out 1iep_ligand_vina_out.pdbqt</pre>

    </div>


    <div class="lessonBlock">

        <small>
            POR QUE EXHAUSTIVENESS = 32?
        </small>

        <h4>
            Porque o imatinib é um caso mais desafiador.
        </h4>

        <p>
            O padrão do Vina é 8. A documentação oficial
            utiliza 32 neste exemplo para tornar a busca
            mais consistente. Mais exhaustiveness significa
            mais esforço computacional, não uma garantia
            automática de resultado correto.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                id="runDocking">

            ▶ Executar exemplo

        </button>

        <span class="actionText">
            Observe a molécula e o terminal abaixo.
        </span>

    </div>


    <div class="simulation"
         id="simulation">

        <div class="stage">

            <img
                class="stageProtein"
                src="assets/tutorials/vina/bcr_abl_imatinib_1iep.png"
                alt="c-Abl"
            >

            <div class="pocket"></div>

            <img
                class="stageLigand"
                src="assets/tutorials/vina/imatinib_structure.png"
                alt="Imatinib"
            >

            <div class="stageStatus"
                 id="stageStatus">

                Aguardando execução

            </div>

        </div>

        <div class="terminal"
             id="terminal">$ aguardando comando...</div>

    </div>

</section>

`;

}


function stepSix(){

return `

<section class="step" data-step-pane="6">

    <span class="stepLabel">
        ETAPA 06 · INTERPRETAÇÃO
    </span>

    <h3>
        O docking terminou. E agora?
    </h3>

    <p class="stepLead">
        Esta é a parte mais importante do tutorial.
        Uma execução não vira resultado científico apenas
        porque o terminal imprimiu números.
    </p>


    <div class="resultTable">

        <div class="resultRow head">

            <span>Mode</span>
            <span>Affinity</span>
            <span>RMSD l.b.</span>
            <span>Leitura inicial</span>

        </div>

        <div class="resultRow best">

            <span>1</span>
            <span>−13.23</span>
            <span>0.000</span>
            <span>melhor score da execução</span>

        </div>

        <div class="resultRow">

            <span>2</span>
            <span>−11.29</span>
            <span>0.9857</span>
            <span>pose alternativa próxima</span>

        </div>

        <div class="resultRow">

            <span>3</span>
            <span>−11.28</span>
            <span>3.044</span>
            <span>geometria mais distinta</span>

        </div>

    </div>


    <div class="lessonBlock blue">

        <small>
            O QUE SIGNIFICA −13.23?
        </small>

        <h4>
            É um score do Vina, não uma medida
            experimental direta de afinidade.
        </h4>

        <p>
            Ele ajuda a ordenar as soluções produzidas
            dentro do mesmo protocolo. Não devemos tratá-lo
            automaticamente como ΔG experimental.
        </p>

    </div>


    <div class="lessonBlock">

        <small>
            POR QUE MODE 1 TEM RMSD 0?
        </small>

        <h4>
            Porque ele está sendo comparado
            com o melhor mode da própria execução.
        </h4>

        <p>
            Isso não significa que a pose dockada seja
            idêntica à pose cristalográfica.
            Essa comparação vem na etapa seguinte.
        </p>

    </div>


    <div class="lessonBlock amber">

        <small>
            PERGUNTA CIENTÍFICA
        </small>

        <h4>
            Uma pose com melhor score é automaticamente
            a pose biologicamente correta?
        </h4>

        <p>
            Não. Precisamos observar geometria,
            posição no pocket, contatos, possíveis clashes
            e comparação com controles estruturais.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                id="interpretResult">

            Interpretei os resultados

        </button>

    </div>

</section>

`;

}


function stepSeven(){

return `

<section class="step" data-step-pane="7">

    <span class="stepLabel">
        ETAPA 07 · VALIDAÇÃO
    </span>

    <h3>
        A previsão reproduziu a estrutura experimental?
    </h3>

    <p class="stepLead">
        Essa pergunta fecha o redocking.
        Agora a pose prevista deve ser comparada
        com o imatinib observado experimentalmente
        em 1IEP.
    </p>


    <div class="ioGrid">

        <div class="ioCard">

            <small>
                REFERÊNCIA
            </small>

            <strong>
                Pose cristalográfica
            </strong>

            <p>
                Imatinib observado
                na estrutura 1IEP.
            </p>

        </div>

        <div class="ioCard">

            <small>
                PREDIÇÃO
            </small>

            <strong>
                Pose dockada
            </strong>

            <p>
                Solução produzida pelo
                AutoDock Vina.
            </p>

        </div>

    </div>


    <div class="lessonBlock blue">

        <small>
            O QUE DEVEMOS COMPARAR?
        </small>

        <h4>
            Posição, orientação, RMSD
            e interações com o pocket.
        </h4>

        <p>
            Uma validação adequada verifica se o protocolo
            consegue recuperar uma solução estruturalmente
            semelhante à referência experimental.
        </p>

    </div>


    <div class="lessonBlock amber">

        <small>
            CONCLUSÃO METODOLÓGICA
        </small>

        <h4>
            Docking não é apenas procurar
            o menor score.
        </h4>

        <p>
            Um workflow reprodutível precisa documentar
            estrutura de origem, preparação, protonação,
            grid, parâmetros de busca, versão do software,
            poses produzidas e estratégia de validação.
        </p>

    </div>


    <div class="action">

        <button class="primary"
                id="validateTutorial">

            Concluir validação

        </button>

    </div>


    <div class="finished"
         id="finished">

        <div class="finishedIcon">
            ✓
        </div>

        <div>

            <small>
                100% · GUIDED LAB CONCLUÍDO
            </small>

            <h4>
                Workflow completo
            </h4>

            <p>
                Você acompanhou a origem dos dados,
                preparação, execução, interpretação
                e validação do redocking.
            </p>

        </div>

    </div>

</section>

`;

}


/* ==========================================================
   INSTALL
   ========================================================== */

function install(){

    const article =
        document.querySelector(
            'article[data-tutorial-page="vina"]'
        );


    if(!article)
        return;


    const oldV1 =
        document.getElementById(
            "vinaGuidedLabHost"
        );


    if(oldV1)
        oldV1.remove();


    if(
        document.getElementById(
            "vinaGuidedLabV2Host"
        )
    )
        return;


    const host =
        document.createElement(
            "div"
        );


    host.id =
        "vinaGuidedLabV2Host";


    const what =
        article.querySelector(
            "#vina-what"
        );


    if(
        what &&
        what.parentNode
    ){

        what.insertAdjacentElement(
            "afterend",
            host
        );

    }else{

        article.appendChild(
            host
        );

    }


    const root =
        host.attachShadow({
            mode:"open"
        });


    root.innerHTML = `

<style>
${CSS}
</style>


<section class="lab">


    <header class="labHero">

        <span class="kicker">
            LABIO GUIDED LAB · AUTODOCK VINA
        </span>

        <h2>
            Da estrutura experimental
            ao resultado de docking
        </h2>

        <p>
            Neste laboratório você não vai apenas copiar
            comandos. Primeiro entenderá de onde vêm os dados,
            depois preparará o sistema, executará a busca
            e finalmente interpretará e validará o resultado.
        </p>


        <div class="sourcePanel">


            <div class="sourceIntro">

                <div class="sourceIcon">
                    PDB
                </div>

                <div>

                    <small>
                        DE ONDE VEM A ESTRUTURA?
                    </small>

                    <h3>
                        RCSB Protein Data Bank · 1IEP
                    </h3>

                    <p>
                        Estrutura experimental do domínio
                        quinase de c-Abl em complexo com
                        STI-571, o imatinib.
                    </p>

                    <a
                        class="sourceLink"
                        href="https://www.rcsb.org/structure/1IEP"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Abrir registro 1IEP no RCSB ↗
                    </a>

                </div>

            </div>


            <div class="sourceMeta">

                <div>
                    <small>MÉTODO</small>
                    <strong>Difração de raios X</strong>
                </div>

                <div>
                    <small>RESOLUÇÃO</small>
                    <strong>2,10 Å</strong>
                </div>

                <div>
                    <small>LIGANTE</small>
                    <strong>STI-571 · Imatinib</strong>
                </div>

                <div>
                    <small>RELEASE</small>
                    <strong>2001</strong>
                </div>

            </div>


        </div>


        <div class="experimentMap">

            <small>
                MAPA DO EXPERIMENTO
            </small>

            <div class="mapFlow">

                <div>
                    <span>01</span>
                    <strong>Estrutura experimental</strong>
                    <p>RCSB PDB · 1IEP</p>
                </div>

                <i>→</i>

                <div>
                    <span>02</span>
                    <strong>Preparar inputs</strong>
                    <p>receptor + ligante</p>
                </div>

                <i>→</i>

                <div>
                    <span>03</span>
                    <strong>Executar busca</strong>
                    <p>grid + Vina</p>
                </div>

                <i>→</i>

                <div>
                    <span>04</span>
                    <strong>Validar</strong>
                    <p>previsto × experimental</p>
                </div>

            </div>

        </div>

    </header>


    <div class="progressArea">

        <div class="progressHeader">

            <strong>
                Progresso do laboratório
            </strong>

            <span id="percent">
                0%
            </span>

        </div>

        <div class="progressTrack">

            <div
                class="progressFill"
                id="progressFill">
            </div>

        </div>

        <div
            class="progressNumbers"
            id="progressNumbers">
        </div>

    </div>


    <div class="labBody">

        <aside class="nav">

            <div id="nav"></div>

            <button
                type="button"
                class="reset"
                id="reset">

                Reiniciar laboratório

            </button>

        </aside>


        <main
            class="content"
            id="content">

            ${stepOne()}
            ${stepTwo()}
            ${stepThree()}
            ${stepFour()}
            ${stepFive()}
            ${stepSix()}
            ${stepSeven()}

        </main>

    </div>


    <div class="toast"
         id="toast">
    </div>


</section>

`;


    setup(
        root
    );

}


/* ==========================================================
   SETUP
   ========================================================== */



/* LABIO_REAL_3D_START */

function installReal3D(root){

    const stage =
        root.querySelector(
            "#simulation .stage"
        );


    const step5 =
        root.querySelector(
            '[data-step-pane="5"]'
        );


    if(
        !stage ||
        !step5
    )
        return;


    if(
        stage.dataset.real3dInstalled ===
        "1"
    )
        return;


    stage.dataset.real3dInstalled =
        "1";


    stage.innerHTML = `

<div class="real3DStage">

    <div
        class="real3DViewer"
        id="real3DViewer"
    ></div>


    <div
        class="real3DLoading"
        id="real3DLoading"
    >
        Carregando coordenadas experimentais PDB 1IEP...
    </div>


    <img
        class="real3DFallback"
        id="real3DFallback"
        src="assets/tutorials/vina/bcr_abl_imatinib_1iep_transparent.png"
        alt="Estrutura experimental 1IEP"
    >


    <div class="real3DToolbar">

        <div class="real3DGroup">

            <div class="real3DBadge">

                <i></i>

                PDB 1IEP · experimental

            </div>


            <button
                type="button"
                class="real3DTool active"
                data-real-view="complex"
            >
                Complexo
            </button>


            <button
                type="button"
                class="real3DTool"
                data-real-view="pocket"
            >
                Pocket
            </button>

        </div>


        <div class="real3DGroup">

            <button
                type="button"
                class="real3DTool"
                id="real3DPlay"
            >
                ▶ Reproduzir
            </button>


            <button
                type="button"
                class="real3DTool"
                id="real3DPause"
            >
                Pausar
            </button>


            <button
                type="button"
                class="real3DTool"
                id="real3DReset"
            >
                Reset
            </button>

        </div>

    </div>


    <div
        class="stageStatus"
        id="stageStatus"
    >
        Estrutura experimental · 1IEP
    </div>

</div>

`;


    const simulation =
        root.querySelector(
            "#simulation"
        );


    if(simulation){

        const note =
            document.createElement(
                "div"
            );


        note.className =
            "real3DNote";


        note.innerHTML = `

<span>i</span>

<div>

    <strong>
        Esta é a estrutura tridimensional experimental real.
    </strong>

    <p>
        A rotação permite inspecionar c-Abl,
        o imatinib/STI-571 e o pocket.
        Ela não representa uma trajetória física de docking:
        AutoDock Vina produz poses, não um filme da molécula
        percorrendo o receptor.
    </p>

</div>

`;


        const terminal =
            simulation.querySelector(
                ".terminal"
            );


        if(
            terminal &&
            !simulation.querySelector(
                ".real3DNote"
            )
        ){

            simulation.insertBefore(
                note,
                terminal
            );

        }

    }


    let viewer =
        null;


    let initialized =
        false;


    let initializing =
        false;


    let spinning =
        false;


    const viewerEl =
        root.querySelector(
            "#real3DViewer"
        );


    const loading =
        root.querySelector(
            "#real3DLoading"
        );


    const fallback =
        root.querySelector(
            "#real3DFallback"
        );


    const PDB_URL =
        "assets/tutorials/vina/1IEP.pdb";


    const ligandSel = {
        resn:"STI"
    };


    const proteinSel = {
        hetflag:false
    };


    const pocketSel = {

        hetflag:false,

        byres:true,

        within:{
            distance:5,
            sel:{
                resn:"STI"
            }
        }

    };


    function setActive(
        mode
    ){

        root
            .querySelectorAll(
                "[data-real-view]"
            )
            .forEach(
                button => {

                    button.classList.toggle(
                        "active",
                        button.dataset.realView === mode
                    );

                }
            );

    }


    function pause(){

        if(!viewer)
            return;


        try{

            viewer.spin(
                false
            );

        }catch(e){}


        spinning =
            false;


        const play =
            root.querySelector(
                "#real3DPlay"
            );


        if(play)
            play.classList.remove(
                "active"
            );

    }


    function play(){

        if(!viewer)
            return;


        try{

            viewer.spin(
                "y",
                0.55
            );

            spinning =
                true;

        }catch(e){}


        const playButton =
            root.querySelector(
                "#real3DPlay"
            );


        if(playButton)
            playButton.classList.add(
                "active"
            );

    }


    function complexView(){

        if(!viewer)
            return;


        viewer.setStyle(
            {},
            {}
        );


        /*
          proteína em azul-cinza discreto
        */

        viewer.setStyle(
            proteinSel,
            {
                cartoon:{
                    color:"#8192a6"
                }
            }
        );


        /*
          imatinib/STI real da estrutura 1IEP
        */

        viewer.setStyle(
            ligandSel,
            {

                stick:{
                    colorscheme:"Jmol",
                    radius:0.21
                },

                sphere:{
                    colorscheme:"Jmol",
                    scale:0.23
                }

            }
        );


        viewer.zoomTo();


        viewer.render();


        setActive(
            "complex"
        );


        const status =
            root.querySelector(
                "#stageStatus"
            );


        if(status){

            status.textContent =
                "Complexo experimental c-Abl + STI-571";

        }

    }


    function pocketView(){

        if(!viewer)
            return;


        viewer.setStyle(
            {},
            {}
        );


        /*
          receptor inteiro mais discreto
        */

        viewer.setStyle(
            proteinSel,
            {
                cartoon:{
                    color:"#c6ced7",
                    opacity:0.48
                }
            }
        );


        /*
          resíduos até 5 Å do STI
        */

        viewer.setStyle(
            pocketSel,
            {

                stick:{
                    colorscheme:"Jmol",
                    radius:0.16
                }

            }
        );


        viewer.setStyle(
            ligandSel,
            {

                stick:{
                    colorscheme:"Jmol",
                    radius:0.23
                },

                sphere:{
                    colorscheme:"Jmol",
                    scale:0.25
                }

            }
        );


        viewer.zoomTo(
            ligandSel
        );


        viewer.render();


        setActive(
            "pocket"
        );


        const status =
            root.querySelector(
                "#stageStatus"
            );


        if(status){

            status.textContent =
                "Pocket experimental · resíduos próximos ao STI-571";

        }

    }


    async function initViewer(){

        if(
            initialized ||
            initializing
        )
            return;


        initializing =
            true;


        try{

            if(
                !window.$3Dmol
            ){

                throw new Error(
                    "3Dmol.js indisponível"
                );

            }


            const response =
                await fetch(
                    PDB_URL,
                    {
                        cache:"force-cache"
                    }
                );


            if(!response.ok){

                throw new Error(
                    "PDB HTTP " +
                    response.status
                );

            }


            const pdb =
                await response.text();


            viewer =
                window.$3Dmol
                    .createViewer(
                        viewerEl,
                        {

                            backgroundColor:
                                "#ffffff",

                            backgroundAlpha:
                                0,

                            antialias:
                                true

                        }
                    );


            viewer.addModel(
                pdb,
                "pdb"
            );


            complexView();


            initialized =
                true;


            loading.classList.add(
                "hidden"
            );


            setTimeout(
                () => {

                    viewer.resize();
                    viewer.render();

                    play();

                },
                120
            );


        }catch(error){

            console.error(
                "[LABIO VINA REAL 3D]",
                error
            );


            loading.textContent =
                "Viewer 3D indisponível — exibindo estrutura de referência.";


            fallback.style.display =
                "block";


            setTimeout(
                () =>
                    loading.classList.add(
                        "hidden"
                    ),
                1300
            );

        }finally{

            initializing =
                false;

        }

    }


    /* ======================================================
       VIEW BUTTONS
       ====================================================== */

    root.addEventListener(
        "click",
        event => {

            const view =
                event.target.closest(
                    "[data-real-view]"
                );


            if(view){

                const mode =
                    view.dataset.realView;


                if(mode === "complex")
                    complexView();


                if(mode === "pocket")
                    pocketView();


                return;

            }


            if(
                event.target.closest(
                    "#real3DPlay"
                )
            ){

                play();

                return;

            }


            if(
                event.target.closest(
                    "#real3DPause"
                )
            ){

                pause();

                return;

            }


            if(
                event.target.closest(
                    "#real3DReset"
                )
            ){

                pause();

                complexView();

                setTimeout(
                    play,
                    100
                );

            }

        }
    );


    /* ======================================================
       QUANDO A ETAPA 5 APARECER, INICIALIZAR
       ====================================================== */

    function checkVisibility(){

        if(
            step5.classList.contains(
                "active"
            )
        ){

            initViewer()
                .then(
                    () => {

                        if(viewer){

                            setTimeout(
                                () => {

                                    viewer.resize();
                                    viewer.render();

                                },
                                80
                            );

                        }

                    }
                );

        }else{

            pause();

        }

    }


    const stepObserver =
        new MutationObserver(
            checkVisibility
        );


    stepObserver.observe(
        step5,
        {
            attributes:true,
            attributeFilter:[
                "class"
            ]
        }
    );


    checkVisibility();


    /* ======================================================
       DURANTE "EXECUTAR EXEMPLO"
       ====================================================== */

    const run =
        root.querySelector(
            "#runDocking"
        );


    if(run){

        run.addEventListener(
            "click",
            function(){

                initViewer()
                    .then(
                        () => {

                            if(!viewer)
                                return;


                            play();


                            /*
                              Depois do início da execução,
                              aproximamos a câmera do pocket real.
                            */

                            setTimeout(
                                () => {

                                    pocketView();

                                    play();

                                },
                                950
                            );


                            /*
                              Ao terminar o exemplo,
                              deixamos o pocket visível para
                              interpretação.
                            */

                            setTimeout(
                                () => {

                                    pocketView();

                                    pause();

                                },
                                3450
                            );

                        }
                    );

            }
        );

    }


    /* ======================================================
       RESET
       ====================================================== */

    const reset =
        root.querySelector(
            "#reset"
        );


    if(reset){

        reset.addEventListener(
            "click",
            function(){

                if(viewer){

                    pause();
                    complexView();

                }

            }
        );

    }


    window.LABIO_VINA_REAL3D = {

        init:
            initViewer,

        complex:
            complexView,

        pocket:
            pocketView,

        play:
            play,

        pause:
            pause

    };

}

/* LABIO_REAL_3D_END */


function setup(root){

    let completed =
        new Set();


    let current =
        1;


    let toastTimer =
        null;


    try{

        const stored =
            JSON.parse(
                localStorage.getItem(
                    STORAGE_KEY
                ) || "[]"
            );


        if(
            Array.isArray(stored)
        ){

            stored.forEach(
                n => {

                    n = Number(n);

                    if(
                        n >= 1 &&
                        n <= 7
                    ){

                        completed.add(
                            n
                        );

                    }

                }
            );

        }

    }catch(e){}


    const $ =
        selector =>
            root.querySelector(
                selector
            );


    const $$ =
        selector =>
            [
                ...root.querySelectorAll(
                    selector
                )
            ];


    function save(){

        try{

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(
                    [...completed]
                )
            );

        }catch(e){}

    }


    function progress(){

        return Math.round(
            completed.size /
            7 *
            100
        );

    }


    function toast(
        text,
        warning=false
    ){

        const box =
            $("#toast");


        box.textContent =
            text;


        box.classList.toggle(
            "warning",
            warning
        );


        box.classList.add(
            "show"
        );


        clearTimeout(
            toastTimer
        );


        toastTimer =
            setTimeout(
                () =>
                    box.classList.remove(
                        "show"
                    ),
                3300
            );

    }


    function requiredBefore(step){

        for(
            let i=1;
            i<step;
            i++
        ){

            if(
                !completed.has(i)
            )
                return i;

        }


        return null;

    }


    function canOpen(step){

        const missing =
            requiredBefore(step);


        if(missing){

            toast(
                "⚠ Você tentou pular uma etapa. " +
                "Conclua primeiro a etapa " +
                missing +
                ": " +
                STEPS[missing-1].title +
                ".",
                true
            );


            return false;

        }


        return true;

    }


    function renderNav(){

        let lastPhase =
            null;


        let output =
            "";


        STEPS.forEach(
            step => {

                if(
                    step.phase !==
                    lastPhase
                ){

                    output +=
                        '<div class="phaseTitle">' +
                        step.phase +
                        '</div>';


                    lastPhase =
                        step.phase;

                }


                output += `

<button
    type="button"
    class="navButton"
    data-open-step="${step.id}"
>

    <span class="navNum">
        0${step.id}
    </span>

    <span>

        <strong>
            ${step.title}
        </strong>

        <small>
            ${step.subtitle}
        </small>

    </span>

    <span class="navCheck">
        ○
    </span>

</button>

`;

            }
        );


        $("#nav").innerHTML =
            output;


        $("#progressNumbers")
            .innerHTML =
            STEPS.map(
                step => `

<div data-progress="${step.id}">
    <b>${step.id}</b>
    <span>${step.title}</span>
</div>

`
            ).join("");

    }


    function update(){

        const value =
            progress();


        $("#percent").textContent =
            value + "%";


        $("#progressFill")
            .style.width =
            value + "%";


        $$(".navButton")
            .forEach(
                button => {

                    const n =
                        Number(
                            button.dataset.openStep
                        );


                    button.classList.toggle(
                        "active",
                        n === current
                    );


                    button.classList.toggle(
                        "done",
                        completed.has(n)
                    );


                    button.querySelector(
                        ".navCheck"
                    ).textContent =
                        completed.has(n)
                        ? "✓"
                        : "○";

                }
            );


        $$("[data-progress]")
            .forEach(
                node => {

                    const n =
                        Number(
                            node.dataset.progress
                        );


                    node.classList.toggle(
                        "done",
                        completed.has(n)
                    );

                }
            );


        if(
            value === 100
        ){

            $("#finished")
                ?.classList.add(
                    "show"
                );

        }

    }


    function openStep(step){

        if(
            !canOpen(step)
        )
            return;


        current =
            step;


        $$(".step")
            .forEach(
                pane => {

                    pane.classList.toggle(
                        "active",
                        Number(
                            pane.dataset.stepPane
                        ) === step
                    );

                }
            );


        update();


        root.host.scrollIntoView({
            behavior:"smooth",
            block:"start"
        });

    }


    function complete(step){

        if(
            !canOpen(step)
        )
            return false;


        completed.add(
            step
        );


        save();
        update();


        toast(
            "✓ Etapa " +
            step +
            " concluída · " +
            progress() +
            "%"
        );


        return true;

    }



    /* LABIO_REAL_3D_CALL */
    installReal3D(root);

    renderNav();



    const firstMissing =
        STEPS.find(
            s =>
                !completed.has(s.id)
        );


    current =
        firstMissing
        ? firstMissing.id
        : 7;


    openStep(
        current
    );


    /* navigation */

    root.addEventListener(
        "click",
        event => {

            const nav =
                event.target.closest(
                    "[data-open-step]"
                );


            if(nav){

                openStep(
                    Number(
                        nav.dataset.openStep
                    )
                );

                return;

            }


            const finish =
                event.target.closest(
                    "[data-complete-step]"
                );


            if(finish){

                const step =
                    Number(
                        finish.dataset.completeStep
                    );


                if(
                    complete(step) &&
                    step < 7
                ){

                    setTimeout(
                        () =>
                            openStep(
                                step + 1
                            ),
                        380
                    );

                }

            }

        }
    );


    /* copy */

    root.addEventListener(
        "click",
        async event => {

            const button =
                event.target.closest(
                    "[data-copy-target]"
                );


            if(!button)
                return;


            const target =
                $(
                    "#" +
                    button.dataset.copyTarget
                );


            if(!target)
                return;


            try{

                await navigator.clipboard
                    .writeText(
                        target.textContent.trim()
                    );


                toast(
                    "Comando copiado."
                );

            }catch(e){

                toast(
                    "Não foi possível copiar automaticamente.",
                    true
                );

            }

        }
    );


    /* docking */

    let running =
        false;


    const output = [

        "$ vina --receptor 1iep_receptor.pdbqt ...",

        "",

        "AutoDock Vina",

        "Scoring function : vina",

        "Exhaustiveness   : 32",

        "Search space     : 20 × 20 × 20 Å",

        "",

        "Performing docking search...",

        "Exploring ligand positions ...",

        "Optimizing candidate poses ...",

        "Ranking solutions ...",

        "",

        "mode | affinity | rmsd l.b. | rmsd u.b.",

        "1    | -13.23   | 0.000     | 0.000",

        "2    | -11.29   | 0.9857    | 1.681",

        "3    | -11.28   | 3.044     | 12.41",

        "",

        "Writing: 1iep_ligand_vina_out.pdbqt",

        "",

        "✓ Docking concluído"

    ];


    $("#runDocking")
        .addEventListener(
            "click",
            function(){

                if(
                    !canOpen(5) ||
                    running
                )
                    return;


                running =
                    true;


                const simulation =
                    $("#simulation");


                simulation.classList
                    .remove(
                        "running"
                    );


                void simulation.offsetWidth;


                simulation.classList
                    .add(
                        "running"
                    );


                $("#stageStatus")
                    .textContent =
                    "Explorando poses do imatinib";


                this.disabled =
                    true;


                this.textContent =
                    "Executando...";


                const terminal =
                    $("#terminal");


                terminal.textContent =
                    "";


                let i =
                    0;


                const timer =
                    setInterval(
                        () => {

                            terminal.textContent +=
                                output[i] +
                                "\n";


                            terminal.scrollTop =
                                terminal.scrollHeight;


                            i++;


                            if(
                                i >= output.length
                            ){

                                clearInterval(
                                    timer
                                );

                            }

                        },
                        130
                    );


                setTimeout(
                    () => {

                        running =
                            false;


                        $("#stageStatus")
                            .textContent =
                            "Docking concluído";


                        this.disabled =
                            false;


                        this.textContent =
                            "▶ Executar novamente";


                        complete(
                            5
                        );


                        setTimeout(
                            () =>
                                openStep(6),
                            550
                        );

                    },
                    3400
                );

            }
        );


    /* results */

    $("#interpretResult")
        .addEventListener(
            "click",
            function(){

                if(
                    !canOpen(6)
                )
                    return;


                complete(
                    6
                );


                setTimeout(
                    () =>
                        openStep(7),
                    450
                );

            }
        );


    /* validation */

    $("#validateTutorial")
        .addEventListener(
            "click",
            function(){

                if(
                    !canOpen(7)
                )
                    return;


                complete(
                    7
                );


                $("#finished")
                    .classList.add(
                        "show"
                    );


                toast(
                    "✓ 100% · Guided Lab concluído."
                );

            }
        );


    /* reset */

    $("#reset")
        .addEventListener(
            "click",
            function(){

                completed.clear();


                current =
                    1;


                try{

                    localStorage.removeItem(
                        STORAGE_KEY
                    );

                }catch(e){}


                $("#simulation")
                    .classList.remove(
                        "running"
                    );


                $("#terminal")
                    .textContent =
                    "$ aguardando comando...";


                $("#stageStatus")
                    .textContent =
                    "Aguardando execução";


                $("#finished")
                    .classList.remove(
                        "show"
                    );


                openStep(
                    1
                );


                toast(
                    "Laboratório reiniciado em 0%."
                );

            }
        );


    update();

}


/* ==========================================================
   START
   ========================================================== */

function start(){

    install();

}


if(
    document.readyState ===
    "loading"
){

    document.addEventListener(
        "DOMContentLoaded",
        start
    );

}else{

    start();

}


/* workspace troca views dinamicamente */

let timer =
    null;


const observer =
    new MutationObserver(
        () => {

            clearTimeout(
                timer
            );


            timer =
                setTimeout(
                    () => {

                        if(
                            document.querySelector(
                                'article[data-tutorial-page="vina"]'
                            ) &&
                            !document.getElementById(
                                "vinaGuidedLabV2Host"
                            )
                        ){

                            install();

                        }

                    },
                    180
                );

        }
    );


observer.observe(
    document.documentElement,
    {
        childList:true,
        subtree:true
    }
);


window.LABIO_VINA_GUIDED_V2 = {
    install
};

})();

