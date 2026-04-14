// Status de um teste individual
export type TestStatus = 'PASS' | 'FAIL' | 'SKIP' | 'RUNNING';

// Resultado de um teste individual
export interface TestResult {
  status: TestStatus;
  value?: unknown;
  expected?: unknown;
  unit?: string;
  notes?: string;
  timestamp: string; // ISO
  evidence?: string; // base64 (opcional)
}

// Objeto completo com todos os 41 resultados
export interface DiagnosticResults {
  screen: {
    deadPixelRed: TestResult;
    deadPixelGreen: TestResult;
    deadPixelBlue: TestResult;
    deadPixelWhite: TestResult;
    deadPixelBlack: TestResult;
    gradientTest: TestResult;
    subpixelTest: TestResult;
    fps: TestResult;
    resolution: TestResult;
    colorDepth: TestResult;
    colorGamut: TestResult;
    hdrSupport: TestResult;
  };
  touch: {
    basicTouch: TestResult;
    multitouchGrid: TestResult;
    drawingCanvas: TestResult;
    swipe4dirs: TestResult;
    pinchZoom: TestResult;
    touchLatency: TestResult;
    touchPressure: TestResult;
  };
  camera: {
    frontCamera: TestResult;
    rearCamera: TestResult;
    photoFront: TestResult;
    photoRear: TestResult;
    flashTorch: TestResult;
    autoFocus: TestResult;
  };
  audio: {
    speakerTest: TestResult;
    microphone: TestResult;
    voiceRecording: TestResult;
    playbackRecord: TestResult;
  };
  sensors: {
    accelerometer: TestResult;
    gyroscope: TestResult;
    compass: TestResult;
    proximity: TestResult;
    ambientLight: TestResult;
  };
  connectivity: {
    wifiOnline: TestResult;
    networkSpeed: TestResult;
    bluetooth: TestResult;
    nfc: TestResult;
    gps: TestResult;
    batteryLevel: TestResult;
  };
}

// Categoria disponível para o frontend
export type TestCategory = 'screen' | 'touch' | 'camera' | 'audio' | 'sensors' | 'connectivity';

// ID de um teste específico (para salvar resultado incremental)
export type TestId = keyof DiagnosticResults[TestCategory];

// Response da validação de token
export interface ValidateResponse {
  valid: true;
  serviceOrderId: string;
  storeId: string;
  deviceInfo: {
    storeName: string;
    osNumber: string;
    customerName: string;
  };
}

// Payload para salvar resultado de um teste
export interface SaveTestPayload {
  token: string;
  result: TestResult;
}