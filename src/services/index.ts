import { ENV } from '@/config/env';
import type { MediNestServices } from './contracts';
import { apiServices } from './api';
import { mockServices } from './mock';

export const services: MediNestServices = ENV.useMocks ? mockServices : apiServices;
export type { MediNestServices, ServiceActor } from './contracts';
