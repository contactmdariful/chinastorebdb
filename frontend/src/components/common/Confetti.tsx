import { useEffect, useState, useCallback } from 'react';

interface ConfettiPiece {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
  rotation: number;
  velocityX: number;
  velocityY: number;
  rotationSpeed: number;
  shape: 'square' | 'circle' | 'triangle';
}

interface ConfettiProps {
  duration?: number;
  pieceCount?: number;
}

const colors = [
  'hsl(var(--primary))',
  'hsl(var(--accent))',
  'hsl(340, 75%, 55%)', // Pink
  'hsl(45, 100%, 60%)', // Yellow
  'hsl(200, 80%, 55%)', // Blue
  'hsl(280, 70%, 60%)', // Purple
];

const Confetti = ({ duration = 4000, pieceCount = 50 }: ConfettiProps) => {
  const [pieces, setPieces] = useState<ConfettiPiece[]>([]);
  const [isVisible, setIsVisible] = useState(true);

  const createPieces = useCallback(() => {
    const newPieces: ConfettiPiece[] = [];
    const shapes: Array<'square' | 'circle' | 'triangle'> = ['square', 'circle', 'triangle'];
    
    for (let i = 0; i < pieceCount; i++) {
      newPieces.push({
        id: i,
        x: Math.random() * 100,
        y: -10 - Math.random() * 20,
        size: 6 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        velocityX: (Math.random() - 0.5) * 4,
        velocityY: 2 + Math.random() * 3,
        rotationSpeed: (Math.random() - 0.5) * 15,
        shape: shapes[Math.floor(Math.random() * shapes.length)],
      });
    }
    
    return newPieces;
  }, [pieceCount]);

  useEffect(() => {
    const initialPieces = createPieces();
    setPieces(initialPieces);

    // Animation loop
    let animationId: number;
    let lastTime = performance.now();

    const animate = (currentTime: number) => {
      const deltaTime = (currentTime - lastTime) / 16; // normalize to ~60fps
      lastTime = currentTime;

      setPieces(prevPieces =>
        prevPieces.map(piece => ({
          ...piece,
          x: piece.x + piece.velocityX * deltaTime * 0.3,
          y: piece.y + piece.velocityY * deltaTime * 0.5,
          rotation: piece.rotation + piece.rotationSpeed * deltaTime,
          velocityY: piece.velocityY + 0.05 * deltaTime, // gravity
        }))
      );

      animationId = requestAnimationFrame(animate);
    };

    animationId = requestAnimationFrame(animate);

    // Hide after duration
    const timeout = setTimeout(() => {
      setIsVisible(false);
    }, duration);

    return () => {
      cancelAnimationFrame(animationId);
      clearTimeout(timeout);
    };
  }, [createPieces, duration]);

  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
      {pieces.map(piece => (
        <div
          key={piece.id}
          className="absolute transition-opacity"
          style={{
            left: `${piece.x}%`,
            top: `${piece.y}%`,
            width: piece.size,
            height: piece.size,
            transform: `rotate(${piece.rotation}deg)`,
            opacity: piece.y > 120 ? 0 : 1,
          }}
        >
          {piece.shape === 'square' && (
            <div
              className="w-full h-full"
              style={{ backgroundColor: piece.color }}
            />
          )}
          {piece.shape === 'circle' && (
            <div
              className="w-full h-full rounded-full"
              style={{ backgroundColor: piece.color }}
            />
          )}
          {piece.shape === 'triangle' && (
            <div
              className="w-0 h-0"
              style={{
                borderLeft: `${piece.size / 2}px solid transparent`,
                borderRight: `${piece.size / 2}px solid transparent`,
                borderBottom: `${piece.size}px solid ${piece.color}`,
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
};

export default Confetti;
