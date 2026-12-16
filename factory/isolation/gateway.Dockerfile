FROM python:3.13-alpine
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /gateway
COPY gateway.py /gateway/gateway.py
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["python", "/gateway/gateway.py"]
