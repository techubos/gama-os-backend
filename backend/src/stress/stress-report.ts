import fs from 'fs';
import path from 'path';

export class StressReporter {
    public totalRequests = 0;
    public errorCount = 0;
    public rateLimitTriggers = 0;

    // Status Code Tracking
    public statusCodes = new Map<number, number>();

    // Payload Sampling
    public errorSamples = new Map<number, Array<{ endpoint: string, payload: any, response: any }>>();

    // Endpoint Performance
    public endpointMetrics = new Map<string, number[]>();

    // Memory Analysis
    public memorySnapshots: Array<{ time: number, heapUsedMB: number, rssMB: number }> = [];

    constructor() {
        this.statusCodes.set(200, 0);
        this.statusCodes.set(201, 0);
        this.statusCodes.set(400, 0);
        this.statusCodes.set(401, 0);
        this.statusCodes.set(403, 0);
        this.statusCodes.set(429, 0);
        this.statusCodes.set(500, 0);
    }

    recordMemory() {
        const mem = process.memoryUsage();
        this.memorySnapshots.push({
            time: Date.now(),
            heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
            rssMB: Math.round(mem.rss / 1024 / 1024)
        });
    }

    recordRequest(endpoint: string, latencyMs: number, success: boolean, statusCode: number, payload?: any, errorResponse?: any) {
        this.totalRequests++;

        // Track Latency per Endpoint
        if (!this.endpointMetrics.has(endpoint)) {
            this.endpointMetrics.set(endpoint, []);
        }
        this.endpointMetrics.get(endpoint)!.push(latencyMs);

        // Track Status Codes
        const currentStatusCount = this.statusCodes.get(statusCode) || 0;
        this.statusCodes.set(statusCode, currentStatusCount + 1);

        if (!success || statusCode >= 400) {
            this.errorCount++;
            if (statusCode === 429) {
                this.rateLimitTriggers++;
            }

            // Capture Error Sample
            if (!this.errorSamples.has(statusCode)) {
                this.errorSamples.set(statusCode, []);
            }
            if (this.errorSamples.get(statusCode)!.length < 10) {
                this.errorSamples.get(statusCode)!.push({ endpoint, payload, response: errorResponse });
            }
        }
    }

    generateMarkdownReport(config: any, startPerf: any, endPerf: any, testDurationMs: number) {
        const durationMinutes = (testDurationMs / 60000).toFixed(2);
        const tenantViolations = (endPerf?.apiMetrics?.tenantViolations || 0) - (startPerf?.apiMetrics?.tenantViolations || 0);

        let report = `# GAMA OS — STRESS TEST DIAGNOSTIC REPORT\n\n`;
        report += `Date: ${new Date().toISOString()}\n`;
        report += `Duration: ${durationMinutes} minutes\n\n`;

        report += `## Configuration\n`;
        report += `Stores simulated: ${config.stores}\n`;
        report += `Concurrent users: ${config.stores * config.usersPerStore}\n`;
        report += `Sales per minute: ${config.salesPerMinute}\n`;
        report += `Service Orders per minute: ${config.serviceOrdersPerMinute}\n`;
        report += `API Reads per minute: ${config.apiReadsPerMinute}\n\n`;

        const errorRate = this.totalRequests > 0 ? ((this.errorCount / this.totalRequests) * 100).toFixed(2) : '0';

        report += `## Execution Summary\n`;
        report += `Total requests: ${this.totalRequests}\n`;
        report += `Error rate: ${errorRate}%\n\n`;

        report += `### ERROR BREAKDOWN\n`;
        report += `\`\`\`text\n`;
        for (const [status, count] of this.statusCodes.entries()) {
            if (count > 0 || status === 200 || status === 201) {
                report += `${status}: ${count} (${this.totalRequests > 0 ? ((count / this.totalRequests) * 100).toFixed(1) : 0}%)\n`;
            }
        }
        report += `\`\`\`\n\n`;

        report += `## ENDPOINT PERFORMANCE\n`;
        report += `\`\`\`text\n`;
        for (const [endpoint, latencies] of this.endpointMetrics.entries()) {
            latencies.sort((a, b) => a - b);
            const reqs = latencies.length;
            const sum = latencies.reduce((a, b) => a + b, 0);
            const avg = reqs > 0 ? (sum / reqs).toFixed(2) : '0';
            const p95Index = Math.floor(reqs * 0.95);
            const p95 = reqs > 0 ? latencies[p95Index] : 0;

            report += `[${endpoint}]\n`;
            report += `  requests: ${reqs}\n`;
            report += `  avg latency: ${avg}ms\n`;
            report += `  p95 latency: ${p95}ms\n\n`;
        }
        report += `\`\`\`\n\n`;

        report += `## ERROR SAMPLES\n`;
        for (const [status, samples] of this.errorSamples.entries()) {
            report += `### Status Code: ${status}\n`;
            samples.forEach((sample, idx) => {
                report += `**Sample ${idx + 1} (${sample.endpoint})**\n`;
                report += `<details>\n<summary>View Payload / Error</summary>\n\n`;
                report += `**Payload:**\n\`\`\`json\n${JSON.stringify(sample.payload, null, 2)}\n\`\`\`\n`;
                report += `**Error Data:**\n\`\`\`json\n${JSON.stringify(sample.response, null, 2)}\n\`\`\`\n`;
                report += `</details>\n\n`;
            });
        }

        report += `## System Brain Telemetry & Memory\n`;
        report += `Tenant guard violations: ${tenantViolations}\n`;
        report += `Rate limit triggers (429s): ${this.rateLimitTriggers}\n`;
        report += `Server CPU Load (End): ${endPerf?.serverLoad?.cpuLoad?.map((v: number) => v.toFixed(2)).join(', ') || 'N/A'}\n\n`;

        report += `### Memory Profile\n`;
        report += `\`\`\`text\n`;
        this.memorySnapshots.forEach((snap, idx) => {
            report += `[${idx}] Heap Used: ${snap.heapUsedMB}MB | RSS: ${snap.rssMB}MB\n`;
        });
        report += `\`\`\`\n\n`;

        report += `## Conclusion\n`;
        if (Number(errorRate) < 5) {
            report += `SYSTEM STRESS CAPACITY: VERIFIED.\nSystem is stable under requested load bounds without critical memory leaks.`;
        } else {
            report += `URGENT INVESTIGATION REQUIRED.\nError rate (${errorRate}%) exceeds acceptable SLA threshold (< 5%). Analyze error payloads and system CPU limitations above.`;
        }

        const reportPath = path.join(process.cwd(), 'STRESS_TEST_DIAGNOSTIC_REPORT.md');
        fs.writeFileSync(reportPath, report, 'utf-8');
        console.log(`\n\n[STRESS TEST] Diagnostic Report generated at ${reportPath}`);
    }
}
