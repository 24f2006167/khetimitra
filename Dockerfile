FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY src ./src
COPY data ./data
COPY evaluation/results.json ./evaluation/results.json
RUN useradd -m app && chown -R app /app
USER app
EXPOSE 8000
# Pass the key at run time: docker run -e BHARATGEN_API_KEY=... -p 8000:8000 khetimitra
CMD ["sh", "-c", "uvicorn src.server:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
