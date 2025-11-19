import React, { useRef, useEffect, useState, useCallback } from 'react';
import { traceTextOutlines, Point } from '../utils/geometry';

// --- Constants & Physics Config ---
const PHYSICS_STEPS = 4; // Sub-steps for stability
const MOUSE_RADIUS = 80;
const MOUSE_FORCE = 2.5;
const STIFFNESS = 0.08; // How strongly it pulls back to original position
const DAMPING = 0.92; // Friction
const NEIGHBOR_STIFFNESS = 0.5; // Structural integrity of the outline
const NEIGHBOR_DISTANCE_FACTOR = 1.0; // Ideal distance multiplier

interface Particle {
  x: number;
  y: number;
  oldx: number;
  oldy: number;
  ox: number; // Original X (Home)
  oy: number; // Original Y (Home)
  pinned: boolean;
}

interface JellyTextProps {
  text: string;
}

export const JellyText: React.FC<JellyTextProps> = ({ text }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  
  // Mutable state for physics engine to avoid React re-renders during animation loop
  const particlesRef = useRef<Particle[][]>([]);
  const mouseRef = useRef({ x: -1000, y: -1000 });

  // Initialize Canvas Size
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };

    window.addEventListener('resize', updateSize);
    updateSize();
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Initialize Particles (The Mesh)
  useEffect(() => {
    if (dimensions.width === 0 || dimensions.height === 0) return;

    // Generate points from text
    const chains = traceTextOutlines(text, dimensions.width, dimensions.height);
    
    // Convert simple Points to Physics Particles
    particlesRef.current = chains.map(chain => 
      chain.map(p => ({
        x: p.x,
        y: p.y,
        oldx: p.x,
        oldy: p.y,
        ox: p.x,
        oy: p.y,
        pinned: false
      }))
    );

  }, [dimensions, text]);

  // Physics & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;

    const updatePhysics = () => {
      const allChains = particlesRef.current;
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      // Verlet Integration Step
      for (let step = 0; step < PHYSICS_STEPS; step++) {
        allChains.forEach(chain => {
          const chainLength = chain.length;
          
          for (let i = 0; i < chainLength; i++) {
            const p = chain[i];
            if (p.pinned) continue;

            // 1. Velocity and Damping (Verlet standard)
            // temp var for current velocity calculation
            const vx = (p.x - p.oldx) * DAMPING;
            const vy = (p.y - p.oldy) * DAMPING;

            p.oldx = p.x;
            p.oldy = p.y;
            p.x += vx;
            p.y += vy;

            // 2. Home Spring Force (Pull back to original shape)
            // We add this directly to position for immediate constraint effect, 
            // or as an accumulation of force. For jelly, soft constraint is better.
            const dxHome = p.ox - p.x;
            const dyHome = p.oy - p.y;
            p.x += dxHome * STIFFNESS;
            p.y += dyHome * STIFFNESS;

            // 3. Mouse Repulsion (Interaction)
            const dxMouse = p.x - mx;
            const dyMouse = p.y - my;
            const distSq = dxMouse * dxMouse + dyMouse * dyMouse;

            if (distSq < MOUSE_RADIUS * MOUSE_RADIUS && distSq > 0) {
              const dist = Math.sqrt(distSq);
              const force = (MOUSE_RADIUS - dist) / MOUSE_RADIUS; // 0 to 1
              const angle = Math.atan2(dyMouse, dxMouse);
              
              const pushX = Math.cos(angle) * force * MOUSE_FORCE;
              const pushY = Math.sin(angle) * force * MOUSE_FORCE;

              p.x += pushX;
              p.y += pushY;
            }

            // 4. Neighbor Constraints (Stick constraints to keep outline intact)
            // Connect current point to next point
            const nextIndex = (i + 1) % chainLength;
            const prevIndex = (i - 1 + chainLength) % chainLength;
            const neighbors = [chain[prevIndex], chain[nextIndex]];

            neighbors.forEach(neighbor => {
               const dx = neighbor.x - p.x;
               const dy = neighbor.y - p.y;
               const dist = Math.sqrt(dx*dx + dy*dy);
               
               // Ideally, we want them to be their original distance apart. 
               // But simplified: just keep them relatively close without calculating exact original arc length 
               // (assuming uniform distribution from trace function).
               // A simple spring between neighbors:
               if (dist > 0) {
                  // Calculate original distance between these two points? 
                  // For simplicity in this effect, we rely on the Home Spring to maintain overall shape,
                  // and this constraint to just smooth out sharp spikes.
                  const originalDist = Math.sqrt(Math.pow(neighbor.ox - p.ox, 2) + Math.pow(neighbor.oy - p.oy, 2));
                  const delta = dist - (originalDist * NEIGHBOR_DISTANCE_FACTOR);
                  const correction = delta * NEIGHBOR_STIFFNESS;
                  
                  const offX = (dx / dist) * correction * 0.5;
                  const offY = (dy / dist) * correction * 0.5;

                  p.x += offX;
                  p.y += offY;
                  // We don't move neighbor here to avoid double applying in the loop (it will get its turn)
                  // or we could, but simpler is fine for visual fx.
               }
            });
          }
        });
      }
    };

    const draw = () => {
      if (!ctx) return;
      ctx.clearRect(0, 0, dimensions.width, dimensions.height);

      // Draw Mouse Glow
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      
      const gradient = ctx.createRadialGradient(mx, my, 0, mx, my, MOUSE_RADIUS * 1.5);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.1)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, dimensions.width, dimensions.height);


      // Draw Jelly Text
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Neon glow effect
      ctx.shadowBlur = 15;
      ctx.shadowColor = 'rgba(34, 211, 238, 0.6)'; // Cyan glow
      ctx.strokeStyle = '#22d3ee'; // Cyan-400
      ctx.fillStyle = 'rgba(34, 211, 238, 0.15)';

      const allChains = particlesRef.current;
      
      allChains.forEach(chain => {
        if (chain.length < 2) return;

        ctx.beginPath();
        // Start with a midpoint for a smooth closed loop spline
        const first = chain[0];
        const last = chain[chain.length - 1];
        
        // To draw a smooth closed loop, we actually start at the midpoint of the last and first
        // Then quadraticCurveTo through each point to the next midpoint.
        
        const startX = (last.x + first.x) / 2;
        const startY = (last.y + first.y) / 2;
        
        ctx.moveTo(startX, startY);

        for (let i = 0; i < chain.length; i++) {
          const p1 = chain[i];
          const p2 = chain[(i + 1) % chain.length];
          
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;

          ctx.quadraticCurveTo(p1.x, p1.y, midX, midY);
        }

        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
      
      // Reset shadow for next frame
      ctx.shadowBlur = 0;
    };

    const loop = () => {
      updatePhysics();
      draw();
      animationFrameId = requestAnimationFrame(loop);
    };

    loop();

    return () => cancelAnimationFrame(animationFrameId);
  }, [dimensions]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      mouseRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    mouseRef.current = { x: -1000, y: -1000 };
  }, []);

  return (
    <div 
      ref={containerRef} 
      className="w-full h-full cursor-crosshair"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <canvas
        ref={canvasRef}
        width={dimensions.width}
        height={dimensions.height}
        className="block"
      />
    </div>
  );
};