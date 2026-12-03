import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

export default function Media() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (!params.get('tab')) {
    params.set('tab', params.get('photo') ? 'photos' : 'videos');
  }
  return <Navigate to={`/library?${params.toString()}`} replace />;
}
