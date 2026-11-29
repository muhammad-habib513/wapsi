import { defineStorage } from '@aws-amplify/backend';

export const storage = defineStorage({
  name: 'wapsiPhotos',
  access: (allow) => ({
    // Cognito gives group members their group's IAM role, so grant the groups explicitly.
    'item-photos/*': [
      allow.groups(['Users', 'Admins']).to(['read', 'write', 'delete']),
      allow.authenticated.to(['read', 'write']),
    ],
  }),
});
