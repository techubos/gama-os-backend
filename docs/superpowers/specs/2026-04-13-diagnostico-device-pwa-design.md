# Spec: GAMA OS — Módulo Diagnóstico de Dispositivo PWA

**Data:** 2026-04-13
**Versão:** 1.0
**Status:** Aprovado — pronto para implementação

---

## 1. Visão Geral

Módulo PWA de diagnóstico de dispositivos móveis acessível via QR code na OS. O técnico inicia o diagnóstico, o cliente abre o link no celular e roda 41 testes de hardware (tela, toque, câmera, áudio, sensores, conectividade). Resultados são salvos na OS e o dono da loja escolhe se o cliente vê no portal.

**Stack:** Next.js (frontend) + Express/Prisma (backend)
**Autenticação:** Token UUID v4 no URL (sem login)

---

## 2. Arquitetura de Arquivos

### Backend

```
/backend/src/modules/diagnostico/
  diagnostico.routes.ts    — 4 endpoints
  diagnostico.service.ts    — lógica de validação/salvamento
  diagnostico.types.ts      — interfaces TypeScript
```

### Frontend

```
/frontend/src/app/diagnostico/[token]/
  page.tsx                 — Layout accordion + wrapper
  diagnostico.css          — CSS com tokens do design system
  components/
    TestRunner.tsx         — Wrapper que executa cada teste
    TestCard.tsx           — Card visual de teste individual (insight-card style)
    categories/
      ScreenTests.tsx       — Dead pixel, cor, gradiente, fps, resolução, color depth, P3, HDR
      TouchTests.tsx        — Multitouch, drawing, swipe, pinch, latência, pressure
      CameraTests.tsx       — Câmera frontal/traseira, foto, flash, autofoco
      AudioTests.tsx        — Speaker, microfone, gravação, playback
      SensorTests.tsx       — Acelerômetro, giroscópio, bússola, proximidade, luz
      ConnectivityTests.tsx — WiFi, velocidade, Bluetooth, NFC, GPS, bateria
    InstallBanner.tsx       — Banner "Instale para melhor experiência" (opcional)
    ProgressBar.tsx         — Barra de progresso por categoria
    SummaryScreen.tsx        — Tela final com resumo
```

### Prisma

```
/backend/prisma/migrations/.../add_diagnostic_result/
  - Adicionar DIAGNOSIS_PENDING ao enum OSStatus (ainda não existe)
  - Criar modelo DiagnosticResult
  - Adicionar portalDiagnosticVisibility na ServiceOrder
```

---

## 3. Modelo de Dados

### Prisma Schema

```prisma
model DiagnosticResult {
  id             String            @id @default(cuid())
  serviceOrderId String            @unique // 1 resultado por OS
  token          String            @unique // token de acesso (UUID v4)
  status         DiagnosticStatus @default(PENDING)
  results        Json              // objeto com os 41 resultados
  technicianId   String?
  startedAt      DateTime?
  completedAt    DateTime?
  createdAt      DateTime          @default(now())
  updatedAt      DateTime          @updatedAt

  serviceOrder   ServiceOrder      @relation(fields: [serviceOrderId], references: [id])
}

enum DiagnosticStatus {
  PENDING
  IN_PROGRESS
  COMPLETED
}
```

### Campo na ServiceOrder

```prisma
portalDiagnosticVisibility Boolean @default(false)
```

### Interface TypeScript — Resultado de Teste

```typescript
interface TestResult {
  status: 'PASS' | 'FAIL' | 'SKIP' | 'RUNNING';
  value?: any;
  expected?: any;
  unit?: string;
  notes?: string;
  timestamp: string; // ISO
  evidence?: string; // base64 da captura (opcional)
}
```

### Interface TypeScript — Objeto Results Completo

```typescript
interface DiagnosticResults {
  screen: {
    deadPixelRed: TestResult;
    deadPixelGreen: TestResult;
    deadPixelBlue: TestResult;
    deadPixelWhite: TestResult;
    deadPixelBlack: TestResult;
    gradientTest: TestResult;
    subpixelTest: TestResult;
    fps: TestResult;            // 60 vs 120Hz
    resolution: TestResult;     // width x height x dpr
    colorDepth: TestResult;    // 24bit, 30bit
    colorGamut: TestResult;    // sRGB, P3
    hdrSupport: TestResult;    // boolean
  };
  touch: {
    basicTouch: TestResult;
    multitouchGrid: TestResult;  // max simultaneous points
    drawingCanvas: TestResult;
    swipe4dirs: TestResult;
    pinchZoom: TestResult;
    touchLatency: TestResult;   // ms
    touchPressure: TestResult;   // 0-1 (3D Touch)
  };
  camera: {
    frontCamera: TestResult;
    rearCamera: TestResult;
    photoFront: TestResult;     // foto saved OK
    photoRear: TestResult;
    flashTorch: TestResult;      // SKIP on iOS if unsupported
    autoFocus: TestResult;
  };
  audio: {
    speakerTest: TestResult;     // 1kHz tone
    microphone: TestResult;      // waveform detected
    voiceRecording: TestResult;
    playbackRecord: TestResult;
  };
  sensors: {
    accelerometer: TestResult;
    gyroscope: TestResult;
    compass: TestResult;
    proximity: TestResult;       // SKIP on iOS
    ambientLight: TestResult;    // SKIP on iOS
  };
  connectivity: {
    wifiOnline: TestResult;
    networkSpeed: TestResult;   // SKIP on iOS
    bluetooth: TestResult;       // SKIP on iOS
    nfc: TestResult;             // SKIP on iOS
    gps: TestResult;
    batteryLevel: TestResult;    // SKIP on iOS
  };
}
```

---

## 4. API Endpoints

### POST /api/diagnostico/validar
Valida token e retorna dados da OS.

```typescript
// Request
{ token: string }

// Response 200
{
  valid: true,
  serviceOrderId: string,
  storeId: string,
  deviceInfo: { storeName: string, osNumber: string, customerName: string }
}

// Response 401
{ valid: false, error: 'Token inválido ou expirado' }
```

### POST /api/diagnostico/:serviceOrderId/test/:testId
Salva resultado de UM teste específico (incremental).

```typescript
// Request
{ token: string, result: TestResult }

// Response 200
{ saved: true }
```

### POST /api/diagnostico/:serviceOrderId/finalizar
Finaliza diagnóstico e marca como COMPLETED.

```typescript
// Request
{ token: string }

// Response 200
{ completed: true, summary: DiagnosticResults }
```

### PATCH /api/diagnostico/:serviceOrderId/visibility
Altera visibilidade no portal do cliente.

```typescript
// Request (requer auth de dono/técnico da loja)
{ visible: boolean }

// Response 200
{ visible: boolean }
```

---

## 5. Fluxo de Navegação

```
1. Técnico clica "Iniciar Diagnóstico" na OS (app interno)
   → Backend gera token UUID v4, cria DiagnosticResult PENDING
   → Marca OS status DIAGNOSIS_PENDING
   → QR code com URL: /diagnostico/{token}

2. Cliente abre link no celular
   → GET /diagnostico/[token]
   → Tela de boas-vindas: lista das 6 categorias
   → Botão "Começar Diagnóstico"

3. Accordion de Diagnóstico
   ┌─ Tela (0/12)  [░░░░░░░░░░░░░░░░░░░] 0%
   ├─ Toque (0/7)
   ├─ Câmera (0/6)
   ├─ Som (0/4)
   ├─ Sensores (0/6)
   └─ Rede (0/4)

   Usuário expande categoria → vê testes
   Toca no teste → executa → marca PASS/FAIL/SKIP
   Resultado salvo via POST /api/diagnostico/:id/test/:testId

4. Tela Final (após último teste ou "Finalizar")
   Resumo: X PASS | Y FAIL | Z SKIP
   Lista de falhas com detalhes
   "Refazer Diagnóstico" | "Confirmar e Enviar"

5. Técnico vê resultado na OS
   Badge de status do diagnóstico
   Detalhes completos na OS
   Toggle de visibilidade no portal
```

---

## 6. Design Visual — Design System 100% Fidelity

### Tokens CSS (do gama-os-design-system.html)

```css
--bg: #F2F4F7;
--dark: #0F0E11;
--blue: #03369D;
--blue-light: #EEF4FF;
--white: #FFFFFF;
--text-main: #101828;
--text-secondary: #667085;
--border: #E4E7EC;
--red: #D92D20;
--green: #039855;
--yellow: #DC6803;
--radius-card: 16px;
--radius-inner: 12px;
--radius-input: 8px;
```

### Fonte
- **Figtree** — Google Fonts, pesos 400/500/600/700
- Aplicada em todo lugar via `font-family: 'Figtree', sans-serif`

### Test Card — Estrutura Visual

```html
<div class="insight-card">
  <div class="insight-watermark">
    <!-- SVG do ícone do teste, opacity 0.045 -->
  </div>
  <div style="position:relative; z-index:1">
    <div class="card-header">
      <div class="card-icon-badge">
        <!-- SVG 18px stroke-width 1.8 -->
      </div>
      <div class="card-header-text">
        <div class="card-header-title">Nome do Teste</div>
        <div class="card-header-sub">Instrução curta</div>
      </div>
    </div>
    <!-- Conteúdo do teste -->
    <!-- Alert com instrução -->
    <!-- Botões PASS FAIL SKIP -->
  </div>
</div>
```

### Fullscreen para Testes de Cor

```css
.fullscreen-test {
  position: fixed;
  inset: 0;
  width: 100dvw;
  height: 100dvh;
  z-index: 99999;
  background: var(--color);
  touch-action: none;
  user-select: none;
  /* Funciona com viewport-fit=cover no HTML */
}
```

### PWA — Meta Tags e Manifest

```html
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
```

```json
// manifest.json — já existe, não alterar
// Adicionar /diagnostico/* ao scope se necessário
```

### Icon Badge — Regras de Uso

- Sempre SVG outline, stroke-width 1.8
- Tamanho 18px (sm: 14px)
- Cores semânticas: verde (#039855), vermelho (#D92D20), amarelo (#DC6803)
- Badge azul (#03369D) para ações/destaques
- Badge soft (#EEF4FF) para informação neutra

---

## 7. Estratégias por Teste (iOS + Android)

### Tela (CSS Fullscreen)
- `position: fixed; inset: 0; 100dvh; viewport-fit=cover`
- 5 cores sólidas: vermelho, verde, azul, branco, preto
- Gradiente canvas para detectar banding
- Linhas 1px alternadas para subpixel rendering
- FPS via `requestAnimationFrame`

### Toque
- `passive: false` obrigatório para `preventDefault()` funcionar
- Canvas para desenho livre
- Grid 4x6 para multitouch
- `touch.force` para pressure (iPhones com 3D Touch)

### Câmera
- `getUserMedia` com `facingMode: user` e `environment`
- `ImageCapture` para torch (iOS 17+)
- Fallback: overlay branco para simular flash

### Áudio
- `AudioContext.resume()` dentro de click handler (iOS requirement)
- Tom 1kHz via `OscillatorNode` para speaker
- `<audio>` base64 como fallback quando iPhone está no mudo
- `AnalyserNode` para waveform do microfone

### Sensores
- `DeviceMotionEvent.requestPermission()` no iOS 13+ (dentro de clique)
- `DeviceOrientationEvent` para giroscópio e bússola

### Sensores Only-Android (retornam SKIP no iOS)
- Battery API, Vibration API, Network Info API, Web Bluetooth, Web NFC

---

## 8. Critérios de Aceitação

1. Token de diagnóstico gerado automaticamente quando OS entra em `DIAGNOSIS_PENDING`
2. Todos os 41 testes executáveis no Safari iOS e Chrome Android
3. Resultados salvos incrementalmente (cada teste individual)
4. Tela final com resumo + contagem PASS/FAIL/SKIP
5. Técnico consegue ativar/desativar visibilidade no portal
6. Design 100% fiel ao gama-os-design-system.html
7. PWA funciona direto no browser (sem install obrigatório)
8. Salvamento incremental sobrevive a recarregamento da página
9. Wake Lock ativado se disponível (iOS 18.4+)
10. Campo `portalDiagnosticVisibility` na OS funcional

---

## 9. Fora do Escopo (V2)

- Diagnóstico de dispositivos Android via app nativo
- Envio de fotos dos testes como evidência (base64 no TestResult.evidence)
- Comparação antes/depois de reparo
- Relatório em PDF exportável
- Integração com WhatsApp para enviar resultado
