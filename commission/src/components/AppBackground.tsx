import React, { useEffect, useRef } from 'react';

const ACC_PARTICLE_COLORS = ['#94510d', '#684034', '#c87d20'];

export const AppBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const numDots = 90;
    const dots = Array.from({ length: numDots }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: Math.random() * 1.5 + 0.3,
      alpha: Math.random() * 0.45 + 0.15,
      speed: Math.random() * 0.04 + 0.012,
      color: ACC_PARTICLE_COLORS[idx % ACC_PARTICLE_COLORS.length]
    }));

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('resize', handleResize);

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      dots.forEach((dot) => {
        dot.y -= dot.speed;
        if (dot.y < 0) {
          dot.y = height;
          dot.x = Math.random() * width;
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
        ctx.fillStyle = dot.color;
        ctx.globalAlpha = dot.alpha * (0.8 + Math.sin(Date.now() * 0.002 + dot.x) * 0.2);
        ctx.shadowBlur = 6;
        ctx.shadowColor = dot.color;
        ctx.fill();
        ctx.restore();
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return <canvas ref={canvasRef} id="cosmic-canvas" />;
};
