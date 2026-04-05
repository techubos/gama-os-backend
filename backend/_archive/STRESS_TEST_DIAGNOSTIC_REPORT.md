# GAMA OS — STRESS TEST DIAGNOSTIC REPORT

Date: 2026-03-10T18:34:25.884Z
Duration: 2.00 minutes

## Configuration
Stores simulated: 5
Concurrent users: 50
Sales per minute: 150
Service Orders per minute: 100
API Reads per minute: 200

## Execution Summary
Total requests: 896
Error rate: 7.25%

### ERROR BREAKDOWN
```text
200: 333 (37.2%)
201: 498 (55.6%)
404: 65 (7.3%)
```

## ENDPOINT PERFORMANCE
```text
[/sales]
  requests: 299
  avg latency: 29.47ms
  p95 latency: 40ms

[/quotes]
  requests: 72
  avg latency: 10.60ms
  p95 latency: 14ms

[/clients?page=1&limit=20&search=Joao]
  requests: 199
  avg latency: 10.92ms
  p95 latency: 16ms

[/service-orders]
  requests: 199
  avg latency: 27.84ms
  p95 latency: 36ms

[/dashboard/stats]
  requests: 65
  avg latency: 6.35ms
  p95 latency: 11ms

[/reports/sales?period=today]
  requests: 62
  avg latency: 14.71ms
  p95 latency: 21ms

```

## ERROR SAMPLES
### Status Code: 404
**Sample 1 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 2 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 3 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 4 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 5 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 6 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 7 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 8 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 9 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

**Sample 10 (/dashboard/stats)**
<details>
<summary>View Payload / Error</summary>

**Payload:**
```json
{}
```
**Error Data:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found"
  }
}
```
</details>

## System Brain Telemetry & Memory
Tenant guard violations: 0
Rate limit triggers (429s): 0
Server CPU Load (End): N/A

### Memory Profile
```text
[0] Heap Used: 19MB | RSS: 114MB
[1] Heap Used: 22MB | RSS: 81MB
```

## Conclusion
URGENT INVESTIGATION REQUIRED.
Error rate (7.25%) exceeds acceptable SLA threshold (< 5%). Analyze error payloads and system CPU limitations above.