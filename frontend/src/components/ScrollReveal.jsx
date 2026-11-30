import React, { useEffect, useRef, useState } from 'react';

/**
 * Scroll-reveal wrapper (IntersectionObserver).
 * Sections rise into place with a subtle 3D tilt as they enter the viewport.
 */
export default function ScrollReveal({
  children,
  delay = 0,
  direction = 'up',
  distance = 24,
  className = '',
  as: Component = 'div',
}) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return undefined;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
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
      { threshold: 0.07, rootMargin: '0px 0px -32px 0px' }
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
    hiddenTransform = 'perspective(900px) scale3d(0.96, 0.96, 1) translate3d(0, 16px, 0)';
  }

  return (
    <Component
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        // Drop the transform once revealed so sticky/fixed children behave normally
        transform: visible ? 'none' : hiddenTransform,
        transition: `opacity 620ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, transform 680ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`,
        willChange: visible ? 'auto' : 'opacity, transform',
      }}
    >
      {children}
    </Component>
  );
}
