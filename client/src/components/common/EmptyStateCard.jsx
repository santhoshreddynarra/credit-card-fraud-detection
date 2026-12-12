import React from 'react';
import { Inbox } from 'lucide-react';

const EmptyStateCard = ({ title, description, icon: Icon = Inbox, action = null }) => {
  return (
    <section className="empty-state-box">
      <div className="empty-state-icon">
        <Icon size={20} />
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-desc">{description}</p>
      {action ? <div style={{ marginTop: '0.5rem' }}>{action}</div> : null}
    </section>
  );
};

export default EmptyStateCard;
