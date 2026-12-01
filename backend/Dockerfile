# TaskFlow API container image. Build context is the backend/ folder:
#   docker build -t taskflow-api backend
#   docker run -p 8080:80 -e ConnectionStrings__Default="..." -e Jwt__Key="<32+ random chars>" taskflow-api
# The app listens on $PORT if the platform sets it, otherwise on port 80.

FROM mcr.microsoft.com/dotnet/sdk:9.0-alpine AS build
WORKDIR /src
# copy project files first so `restore` is cached until dependencies change
COPY TaskFlow.Core/TaskFlow.Core.csproj TaskFlow.Core/
COPY TaskFlow.Infrastructure/TaskFlow.Infrastructure.csproj TaskFlow.Infrastructure/
COPY TaskFlow.Api/TaskFlow.Api.csproj TaskFlow.Api/
RUN dotnet restore TaskFlow.Api/TaskFlow.Api.csproj
COPY TaskFlow.Core/ TaskFlow.Core/
COPY TaskFlow.Infrastructure/ TaskFlow.Infrastructure/
COPY TaskFlow.Api/ TaskFlow.Api/
RUN dotnet publish TaskFlow.Api/TaskFlow.Api.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:9.0-alpine AS final
WORKDIR /app
COPY --from=build /app/publish .
# Alpine images ship without ICU, so use invariant globalization (no effect on this app's behaviour).
# The image runs as root so it can bind the default port 80.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS=80 \
    DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=true
EXPOSE 80
ENTRYPOINT ["dotnet", "TaskFlow.Api.dll"]
