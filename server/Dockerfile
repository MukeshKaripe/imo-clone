# Stage 1: Build & Publish
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY ["ImoServer.csproj", "./"]
RUN dotnet restore "ImoServer.csproj"

COPY . .
RUN dotnet publish "ImoServer.csproj" -c Release -o /app/publish /p:UseAppHost=false

# Stage 2: Runtime
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app

# Ensure uploads directory exists and is writable
RUN mkdir -p /app/wwwroot/uploads && chmod -R 777 /app/wwwroot/uploads

COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "ImoServer.dll"]
