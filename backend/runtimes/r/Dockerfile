FROM rocker/r-ver:4.4.2

RUN apt-get update && apt-get install -y --no-install-recommends \
      libcurl4-openssl-dev libssl-dev libxml2-dev libfontconfig1-dev \
      libfreetype6-dev libpng-dev libtiff5-dev libjpeg-dev \
    && rm -rf /var/lib/apt/lists/* \
    && Rscript -e 'install.packages(c("data.table","ggplot2","dplyr","tidyr","readr","ape","BiocManager"), repos="https://cloud.r-project.org", Ncpus=2)' \
    && Rscript -e 'BiocManager::install(c("Biostrings","edgeR"), ask=FALSE, update=FALSE, Ncpus=2)'

USER 65534:65534
