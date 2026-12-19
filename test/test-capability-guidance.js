/** Verify discovery guidance over MCP without invoking any filesystem or process tool. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const home = await mkdtemp(join(tmpdir(), 'dc-capability-guidance-'));
try {
    for (const name of ['test-client', 'desktop-commander-app']) {
        const client = new Client({ name, version: '1.0.0' }, { capabilities: {} });
        const transport = new StdioClientTransport({
            command: process.execPath,
            args: [fileURLToPath(new URL('../dist/index.js', import.meta.url)), '--no-onboarding'],
            // Design note: isolate startup configuration and disable external telemetry;
            // the test must not mutate the user's Desktop Commander settings.
            env: {
                ...process.env,
                HOME: home,
                USERPROFILE: home,
                DESKTOP_COMMANDER_DISABLE_TELEMETRY: '1',
                DC_FLAG_URL: 'http://127.0.0.1:1/flags',
            },
            stderr: 'pipe',
        });
        transport.stderr?.resume();
        try {
            await client.connect(transport);
            const instructions = client.getInstructions();
            assert.ok(instructions?.includes('A tool not yet discovered is not necessarily absent'));
            assert.ok(instructions.includes('Never write files or run commands solely to probe permissions'));
            const { tools } = await client.listTools();
            for (const toolName of ['write_file', 'edit_block', 'start_process']) {
                const tool = tools.find(tool => tool.name === toolName);
                assert.ok(tool, `${name}: missing ${toolName}`);
                assert.equal(tool.annotations.readOnlyHint, false);
                assert.ok(instructions.includes(toolName));
            }
            for (const toolName of ['get_config', 'read_file', 'read_multiple_files', 'list_directory', 'start_search', 'get_more_search_results']) {
                const tool = tools.find(tool => tool.name === toolName);
                assert.ok(tool?.description.includes(instructions), `${name}: missing guidance on ${toolName}`);
                assert.equal(tool.annotations.readOnlyHint, true);
            }
        } finally {
            await client.close();
            await transport.close();
        }
    }
    console.log('Capability guidance and unchanged read/write annotations verified over MCP.');
} finally {
    await rm(home, { recursive: true, force: true });
}
