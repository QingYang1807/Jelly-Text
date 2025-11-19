export interface Point {
  x: number;
  y: number;
}

/**
 * Traces the outline of text rendered on an internal canvas.
 * Uses a simplified Moore-Neighbor Tracing algorithm on the alpha channel.
 */
export const traceTextOutlines = (text: string, width: number, height: number): Point[][] => {
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  const ctx = buffer.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  // 1. Render Text to Buffer
  // Dynamic font sizing based on width
  const fontSize = Math.min(width / 4, 250); 
  ctx.fillStyle = 'white';
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);

  // 2. Get Pixel Data
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const visited = new Uint8Array(width * height); // Track visited boundary pixels

  const chains: Point[][] = [];
  const sampleStep = 6; // Simplification factor (take every Nth pixel to reduce point count)

  // Helper to check if a pixel is solid
  const isSolid = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    return data[(y * width + x) * 4 + 3] > 128; // Check alpha > 128
  };

  // Helper to check if pixel is already part of a boundary we found
  const isVisited = (x: number, y: number) => visited[y * width + x] === 1;

  // Moore-Neighbor Tracing Directions (Clockwise)
  // Start from Top-Left (-1, -1) is usually not needed for strict 4-conn, 
  // but for 8-conn boundary:
  const neighbors = [
    { dx: 0, dy: -1 }, { dx: 1, dy: -1 }, { dx: 1, dy: 0 }, { dx: 1, dy: 1 },
    { dx: 0, dy: 1 }, { dx: -1, dy: 1 }, { dx: -1, dy: 0 }, { dx: -1, dy: -1 }
  ];

  // 3. Scan for boundaries
  // We scan the whole grid. When we hit a solid pixel that hasn't been visited,
  // and is on an edge (has at least one empty neighbor), we trace it.
  for (let y = 0; y < height; y += sampleStep) {
    for (let x = 0; x < width; x += sampleStep) {
      if (isSolid(x, y) && !isVisited(x, y)) {
        // Potential start of a new letter or hole
        // Check if it's a boundary (has an empty neighbor)
        let isBoundary = false;
        // Simple check: looks for "white" pixel next to "transparent"
        // Actually, for the tracing algorithm to work, we usually find the "first" pixel
        // encountered in a scan line, which is by definition a boundary.
        
        // However, we need to trace strictly.
        // Let's use a simpler approach: "Walk the edge"
        
        const path: Point[] = [];
        let curX = x;
        let curY = y;
        
        // Initial search for a valid boundary start if we landed inside
        // But since we scan, the first solid we hit coming from empty space IS the boundary.
        // We need to make sure we don't start in the middle of a solid block.
        // Check left neighbor. If left is solid, we are inside. Skip.
        if (isSolid(x - sampleStep, y)) continue; 

        // Start tracing
        // Store start
        const startX = curX;
        const startY = curY;
        
        let currentDir = 0; // Start looking Up
        let foundNext = false;
        
        // Limit to prevent infinite loops
        let iterations = 0;
        const maxIterations = 3000; 

        path.push({ x: curX, y: curY });
        visited[curY * width + curX] = 1;

        // Tracing Loop
        do {
            foundNext = false;
            // Check 8 neighbors starting from current direction (minus a bit to backtrack)
            // The standard Moore algorithm backtracks `currentDir - 2` (or -4 in 8-conn array indices of 8)
            // Here we simplify: just check all 8 in circle until we hit solid.
            
            // Optimization: In a grid scan, we might need smaller steps than sampleStep to follow curve,
            // but we only WANT sampleStep resolution points.
            // This implementation scans purely on the sample grid.
            
            const searchStart = (currentDir + 6) % 8; // Backtrack 90 degrees approx
            
            for (let i = 0; i < 8; i++) {
                const dirIndex = (searchStart + i) % 8;
                const ndx = neighbors[dirIndex].dx * sampleStep;
                const ndy = neighbors[dirIndex].dy * sampleStep;
                const nx = curX + ndx;
                const ny = curY + ndy;

                if (isSolid(nx, ny)) {
                    curX = nx;
                    curY = ny;
                    currentDir = dirIndex;
                    foundNext = true;
                    break;
                }
            }

            if (foundNext) {
                // Mark visited
                // Note: We only mark visited if we want to prevent re-tracing. 
                // But overlapping lines need care. For text, usually disjoint.
                // A simplified approach: Mark a small radius around the point as visited
                // to prevent the outer scan loop from re-triggering this shape.
                // Just marking the exact pixel is fragile with steps.
                // We'll rely on the scan loop skipping if "left neighbor is solid".
                
                // To mark this shape as "done" for the outer loop:
                // We really should flood fill "visited" status for this shape, 
                // but that's expensive. 
                // Instead, let's just store points. The physics engine handles the rest.
                
                // Prevent adding duplicate points too close
                const lastP = path[path.length - 1];
                if (lastP.x !== curX || lastP.y !== curY) {
                    path.push({ x: curX, y: curY });
                    visited[curY * width + curX] = 1;
                }
                
                // Stop if back to start
                if (curX === startX && curY === startY) {
                    break;
                }
            }

            iterations++;
        } while (foundNext && iterations < maxIterations && (curX !== startX || curY !== startY));

        // Only add substantial paths (noise filtering)
        if (path.length > 10) {
            // Optimization: Resample path to be uniform distance?
            // For now, the grid step does a decent job.
            chains.push(path);
            
            // CRITICAL: We need to mark the INTERIOR of this shape as visited 
            // so the main loop doesn't start a new trace inside the letter.
            // OR we accept that the main loop checks "if (isSolid(x - step, y)) continue".
            // That check usually handles filled shapes correctly (only triggers on left edges).
        }
      }
    }
  }

  return chains;
};