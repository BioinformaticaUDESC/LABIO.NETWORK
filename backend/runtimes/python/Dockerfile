FROM python:3.13-slim

RUN pip install --no-cache-dir \
    numpy==2.3.3 \
    pandas==2.3.3 \
    scipy==1.16.2 \
    matplotlib==3.10.6 \
    seaborn==0.13.2 \
    scikit-learn==1.7.2 \
    biopython==1.85 \
    rdkit==2025.9.5 \
    networkx==3.5 \
    statsmodels==0.14.5 \
    sympy==1.14.0 \
    PyYAML==6.0.3

ENV MPLCONFIGDIR=/tmp/matplotlib \
    PYTHONDONTWRITEBYTECODE=1

USER 65534:65534
