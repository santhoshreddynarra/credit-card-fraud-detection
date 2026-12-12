import React from 'react';

const EmptyStateCard = ({ title, description, children = null }) => {
  return (
    <section className="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </section>
  );
};

export default EmptyStateCard;
