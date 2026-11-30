import React, { useEffect, useRef, useState } from 'react';

/**
 * Hardware-accelerated scroll-reveal wrapper using IntersectionObserver.
 * Smoothly elevates cards, charts, and sections with subtle 3D depth as the user scrolls.
 */
export default function ScrollReveal({
  children,
  delay = 0,
  direction = 'up',
  distance = 26,
  className = '',
  as: Component = 'div',
}) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    // Respect reduced-motion accessibility setting immediately
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.07,
        rootMargin: '0px 0px -32px 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  let hiddenTransform = `perspective(900px) translate3d(0, ${distance}px, 0) rotateX(3.5deg)`;
  if (direction === 'left') {
    hiddenTransform = `perspective(900px) translate3d(-${distance}px, 0, 0) rotateY(-3deg)`;
  } else if (direction === 'right') {
    hiddenTransform = `perspective(900px) translate3d(${distance}px, 0, 0) rotateY(3deg)`;
  } else if (direction === 'scale') {
    hiddenTransform = `perspective(900px) scale3d(0.96, 0.96, 1) translate3d(0, 16px, 0)`;
  }

  return (
    <Component
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'perspective(900px) translate3d(0, 0, 0) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)' : hiddenTransform,
        transition: `opacity 620ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, transform 680ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`,
        willChange: visible ? 'auto' : 'opacity, transform',
      }}
    >
      {children}
    </Component>
  );
}
