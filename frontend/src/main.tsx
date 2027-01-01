import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { HomePage } from '@/pages/home';
import { client } from '@/lib/api';
import './index.css';
import './workspace.css';
const Dashboard = lazy(() => import('@/pages/dashboard'));
const Orders = lazy(() => import('@/pages/orders'));
const Products = lazy(() => import('@/pages/products'));
const Categories = lazy(() => import('@/pages/categories'));
const Reports = lazy(() => import('@/pages/reports'));
const Settings = lazy(() => import('@/pages/settings'));
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route path="/status" element={<HomePage />} />
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/orders/:id?" element={<Orders />} />
            <Route path="/products/:id?" element={<Products />} />
            <Route path="/categories/:id?" element={<Categories />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
