# syntax=docker/dockerfile:1
# Calculadora do Simples Nacional (CBS/IBS) da Receita Federal, em versao FIXA.
# Tudo e pinado por hash: o mesmo arquivo gera sempre a mesma calculadora.
#   aplicacao: calculadora-rtc-simples-nacional 1.0.2
#   base:      calculadora-rtc-regime-regular 1.7.3 (V0074), a mesma das listas
#              oficiais da migration 0370. Trocou aqui, gere as listas de novo.
#
# A calculadora NAO tem senha. Nunca abrir a porta 8082 direto na internet.

FROM eclipse-temurin:25-jdk@sha256:a3004be8af9de358fb952d3535a3c3475d16d32430b9dff29f91a6fb8f9c8677 AS montagem

# 1. A base. O manual da Receita manda rodar o flyway no projeto do Simples,
#    mas o plugin so existe no pom do Regime Regular: por isso e gerada la.
ADD https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git#354241487cc78173aa4836084b4a29c4da29d353 /regular
WORKDIR /regular
RUN mkdir -p calculadora/db && sh ./mvnw --batch-mode --errors flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf \
    && test -s calculadora/db/calculadora-pro.db

# 2. A aplicacao.
ADD https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional.git#f90b6525e6d5823e784baecfc6fef0ad2f04b74f /simples
WORKDIR /simples
RUN sh ./mvnw --batch-mode --errors clean package -DskipTests && test -s target/api-simples-nacional.jar

FROM eclipse-temurin:25-jre@sha256:daac5882d913911e9e6a8636545b89fa774963a97a2f18f57825d288246ff15a
RUN useradd --system --no-create-home calculadora
WORKDIR /app
COPY --from=montagem /simples/target/api-simples-nacional.jar ./
COPY --from=montagem /regular/calculadora/db/calculadora-pro.db ./calculadora/db/
USER calculadora
EXPOSE 8082
# -UseBASE64Intrinsics: recomendacao do manual da Receita.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:-UseBASE64Intrinsics", "-Dspring.profiles.active=offline", "-jar", "api-simples-nacional.jar"]
