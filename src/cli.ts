#!/usr/bin/env node
import * as path from 'path';
import { generateMergedReport } from './merge';
import { HeatmapConfig } from './config';

interface MergeCliOptions {
  inputs: string[];
  outputDir: string;
  zip?: boolean;
  zipPath?: string;
}

function parseMergeArgs(args: string[]): MergeCliOptions {
  const inputs: string[] = [];
  let outputDir = './heatmap-report';
  let zip: boolean | undefined;
  let zipPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-o' || arg === '--output') {
      outputDir = args[++i] || outputDir;
    } else if (arg.startsWith('--output=')) {
      outputDir = arg.slice('--output='.length);
    } else if (arg === '--zip') {
      zip = true;
    } else if (arg === '--no-zip') {
      zip = false;
    } else if (arg === '--zip-path') {
      zipPath = args[++i];
    } else if (arg.startsWith('--zip-path=')) {
      zipPath = arg.slice('--zip-path='.length);
    } else if (arg === '-h' || arg === '--help') {
      throw new Error('help');
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      inputs.push(arg);
    }
  }

  if (!inputs.length) {
    throw new Error('No input coverage files provided');
  }

  return { inputs, outputDir, zip, zipPath };
}

function usage(): string {
  return [
    'Usage:',
    '  playwright-coverage-heatmaps merge <coverage-data.json|report.zip|report-dir>... [options]',
    '',
    'Options:',
    '  -o, --output <dir>     Output report directory (default: ./heatmap-report)',
    '  --zip                  Create a zip archive and remove the unzipped directory',
    '  --zip-path <path>      Custom zip archive path (default: <outputDir>.zip)',
    '  -h, --help             Show this help',
  ].join('\n');
}

export function runCli(argv: string[]): number {
  const args = argv.slice(2);
  const command = args[0];

  if (!command || command === '-h' || command === '--help') {
    console.log(usage());
    return 0;
  }

  if (command === '-v' || command === '--version') {
    const pkg = require(path.join(__dirname, '..', 'package.json'));
    console.log(pkg.version);
    return 0;
  }

  if (command !== 'merge') {
    console.error(`Unknown command: ${command}\n`);
    console.error(usage());
    return 1;
  }

  try {
    const parsed = parseMergeArgs(args.slice(1));
    const options: Partial<HeatmapConfig> = { outputDir: parsed.outputDir };
    if (parsed.zip !== undefined) {
      options.zip = parsed.zip;
    }
    if (parsed.zipPath !== undefined) {
      options.zipPath = parsed.zipPath;
    }

    const result = generateMergedReport(parsed.inputs, parsed.outputDir, options);
    console.log(`[Heatmap] Merged ${parsed.inputs.length} coverage input(s)`);
    console.log(`[Heatmap] Found ${result.merge.pages.length} unique page(s)`);
    console.log(`Coverage report generated: ${path.join(result.outputDir, 'index.html')}`);

    if (result.archivePath) {
      console.log(`Coverage archive created: ${result.archivePath}`);
    }
    return 0;
  } catch (error: any) {
    if (error && error.message === 'help') {
      console.log(usage());
      return 0;
    }
    console.error(`[Heatmap] Merge failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = runCli(process.argv);
}
