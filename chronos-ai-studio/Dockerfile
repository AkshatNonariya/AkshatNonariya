FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY chronos chronos
COPY vendor vendor
RUN useradd -m -u 10001 studio && mkdir -p /data && chown studio:studio /data
USER studio
ENV APP_ENV=production CHRONOS_DATA=/data PORT=7860 PYTHONUNBUFFERED=1
VOLUME ["/data"]
EXPOSE 7860
CMD ["sh","-c","uvicorn chronos.api:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1"]
