# SYSTEM LOAD TEST RESULT

Date: 2026-03-10T18:06:24.632Z
Duration: 5.00 minutes

## Configuration
Stores simulated: 50
Concurrent users: 500
Sales per minute: 200
Service Orders per minute: 100
API Reads per minute: 500

## Execution Summary
Total requests: 3986
Average latency: 7.94ms
P95 latency: 13ms
Error rate: 59.28%

## System Brain Telemetry
Tenant guard violations: 0
Rate limit triggers (429s): 0
New Slow queries logged: 0

Server CPU Load (End): 3.75, 3.85, 3.46
Memory Usage (End): 99% (16225MB)

## Conclusion
System experienced degradation under load. Check limits and optimizations.
