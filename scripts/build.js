#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('Building Claude Code Router...');

try {
  // Skip deletion, just ensure directory exists and overwrite files
  
  // Ensure dist and dist/node_modules directories exist
  fs.mkdirSync('dist/node_modules', { recursive: true });
  
  // Build the main CLI application with native module externals
  console.log('Building CLI application...');
  const externals = [
    'better-sqlite3',
    'sqlite3',
    'fsevents',
    'cpu-features'
  ];
  const externalFlags = externals.map(ext => `--external:${ext}`).join(' ');
  execSync(`esbuild src/cli.ts --bundle --platform=node --outfile=dist/cli.js ${externalFlags}`, { stdio: 'inherit' });
  
  // Copy native dependencies to dist if they exist
  console.log('Copying native dependencies...');
  try {
    if (fs.existsSync('node_modules/better-sqlite3')) {
      // Ensure the destination directory structure exists
      fs.mkdirSync('dist/node_modules/better-sqlite3/build/Release', { recursive: true });
      fs.mkdirSync('dist/node_modules/better-sqlite3/lib', { recursive: true });
      
      // Always copy the native module file
      const nativeModuleSrc = 'node_modules/better-sqlite3/build/Release/better_sqlite3.node';
      const nativeModuleDest = 'dist/node_modules/better-sqlite3/build/Release/better_sqlite3.node';
      
      if (fs.existsSync(nativeModuleSrc)) {
        execSync(`shx cp -f ${nativeModuleSrc} ${nativeModuleDest}`, { stdio: 'inherit' });
        console.log('Copied better-sqlite3 native module');
      }
      
      // Always copy package.json
      const packageJsonSrc = 'node_modules/better-sqlite3/package.json';
      const packageJsonDest = 'dist/node_modules/better-sqlite3/package.json';
      if (fs.existsSync(packageJsonSrc)) {
        execSync(`shx cp -f ${packageJsonSrc} ${packageJsonDest}`, { stdio: 'inherit' });
        console.log('Copied better-sqlite3 package.json');
      }
      
      // Also copy the lib directory contents
      const libSrc = 'node_modules/better-sqlite3/lib';
      const libDest = 'dist/node_modules/better-sqlite3/lib';
      if (fs.existsSync(libSrc)) {
        execSync(`shx cp -rf ${libSrc}/* ${libDest}/`, { stdio: 'inherit' });
        console.log('Copied better-sqlite3 lib directory');
      }
    }
  } catch (e) {
    console.log('No native dependencies to copy or copy failed:', e.message);
  }
  
  // Copy the tiktoken WASM file only if it doesn't exist
  console.log('Copying tiktoken WASM file...');
  const tiktokenDest = 'dist/tiktoken_bg.wasm';
  if (!fs.existsSync(tiktokenDest)) {
    execSync(`shx cp node_modules/tiktoken/tiktoken_bg.wasm ${tiktokenDest}`, { stdio: 'inherit' });
  } else {
    console.log('tiktoken WASM file already exists, skipping');
  }
  
  // Build the UI
  console.log('Building UI...');
  // Check if node_modules exists in ui directory, if not install dependencies
  if (!fs.existsSync('ui/node_modules')) {
    console.log('Installing UI dependencies...');
    execSync('cd ui && npm install', { stdio: 'inherit' });
  }
  execSync('cd ui && npm run build', { stdio: 'inherit' });
  
  // Copy the built UI index.html to dist only if it doesn't exist or has changed
  console.log('Copying UI build artifacts...');
  const uiIndexDest = 'dist/index.html';
  if (!fs.existsSync(uiIndexDest)) {
    execSync(`shx cp ui/dist/index.html ${uiIndexDest}`, { stdio: 'inherit' });
  } else {
    // Always overwrite index.html since UI was just rebuilt
    execSync(`shx cp -f ui/dist/index.html ${uiIndexDest}`, { stdio: 'inherit' });
  }
  
  console.log('Build completed successfully!');
} catch (error) {
  console.error('Build failed:', error.message);
  process.exit(1);
}