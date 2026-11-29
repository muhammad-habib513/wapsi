import { defineFunction } from '@aws-amplify/backend';

export const stats = defineFunction({ name: 'stats', timeoutSeconds: 15 });
