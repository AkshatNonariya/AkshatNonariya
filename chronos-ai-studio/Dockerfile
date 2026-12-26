FROM python:3.12-slim
ARG WITH_BLENDER=0
ARG WITH_PIPER=0
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
    && if [ "$WITH_BLENDER" = "1" ]; then apt-get install -y --no-install-recommends blender libegl1 libegl-mesa0 libgl1 libgl1-mesa-dri; fi \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && if [ "$WITH_PIPER" = "1" ]; then pip install --no-cache-dir piper-tts; fi
COPY chronos chronos
COPY vendor vendor
RUN useradd -m -u 10001 studio && mkdir -p /data && chown studio:studio /data
USER studio
ENV APP_ENV=production CHRONOS_DATA=/data PORT=7860 PYTHONUNBUFFERED=1
EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.environ.get('PORT','7860')+'/health',timeout=4)"
CMD ["sh","-c","uvicorn chronos.api:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1 --no-access-log"]
