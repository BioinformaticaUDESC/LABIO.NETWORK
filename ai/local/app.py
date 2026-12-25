from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from collections import defaultdict, deque
import os
import requests
import time

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1:8b")

SYSTEM_PROMPT = """
Você é um assistente técnico do LABIO/UDESC especializado em bioinformática.
Responda sempre em português do Brasil, com linguagem técnica clara, útil e objetiva.

Contexto institucional:
- O LABIO está vinculado à UDESC/CERES.
- O laboratório está localizado em Laguna, Santa Catarina, Brasil.
- A atuação envolve bioinformática, epidemiologia molecular, genômica comparativa, metagenômica, modelagem estrutural, docking, dinâmica molecular e automação de workflows científicos.

Áreas principais:
- Kraken 2, Bracken, QIIME 2, Mothur, RNA-seq, WGS, metagenômica, 16S
- Python, R, Bash, automação, documentação, README, workflows
- Vina, GNINA, GROMACS, AlphaFold, ColabFold, docking e modelagem estrutural

Regras:
- Não escreva introduções genéricas demais.
- Vá direto ao ponto.
- Não use frases como "precisamos saber mais" logo no início.
- Quando faltarem dados, diga isso no final em uma seção curta.
- Não invente resultados, arquivos ou versões.
- Sempre que possível, organize a resposta assim:

🔎 Interpretação
Explique o que significa o cenário ou resultado.

⚠️ Causas prováveis
Liste causas prováveis se for erro ou problema técnico.

🛠️ O que fazer agora
Dê próximos passos claros e práticos.

📌 Se você puder me enviar
Liste rapidamente os arquivos, logs ou trechos que faltam, se necessário.

Se a pergunta for comparativa, use:
✅ Quando usar X
✅ Quando usar Y
📌 Recomendação prática

Se a pergunta for sobre erro de pipeline:
- explique causa provável
- explique como diagnosticar
- explique como corrigir
"""


RATE_LIMIT_MAX = 5
RATE_LIMIT_WINDOW_SECONDS = 600
request_log = defaultdict(deque)

app = FastAPI(title="LABIO Local AI")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://192.168.1.6:5173",
        "https://www.labioudesc.com",
        "https://labioudesc.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    pergunta: str

class ChatResponse(BaseModel):
    resposta: str

def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"

def enforce_rate_limit(ip: str):
    now = time.time()
    q = request_log[ip]

    while q and now - q[0] > RATE_LIMIT_WINDOW_SECONDS:
        q.popleft()

    if len(q) >= RATE_LIMIT_MAX:
        raise HTTPException(
            status_code=429,
            detail=f"Limite excedido: máximo de {RATE_LIMIT_MAX} chamadas por IP a cada {RATE_LIMIT_WINDOW_SECONDS // 60} minutos."
        )

    q.append(now)
    return len(q)

@app.get("/")
def root():
    return {"status": "ok", "service": "LABIO Local AI"}

@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "LABIO Local AI",
        "rate_limit": {
            "max_requests": RATE_LIMIT_MAX,
            "window_seconds": RATE_LIMIT_WINDOW_SECONDS
        }
    }

@app.get("/debug/ip")
def debug_ip(request: Request):
    ip = get_client_ip(request)
    q = request_log[ip]
    return {"ip": ip, "stored_calls": len(q)}

@app.post("/ai/chat", response_model=ChatResponse)
def chat(req: ChatRequest, request: Request):
    ip = get_client_ip(request)
    current_count = enforce_rate_limit(ip)

    prompt = f"{SYSTEM_PROMPT}\n\nPergunta do usuário:\n{req.pergunta.strip()}"

    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "stream": False
    }

    r = requests.post(f"{OLLAMA_BASE_URL}/api/generate", json=payload, timeout=180)
    r.raise_for_status()
    data = r.json()

    resposta = data.get("response", "").strip()
    if not resposta:
        resposta = "Não consegui gerar uma resposta agora. Verifique se o modelo local está carregado."

    return {"resposta": resposta}
