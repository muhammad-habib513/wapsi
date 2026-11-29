import { defineBackend } from '@aws-amplify/backend';
import { Stack, Duration } from 'aws-cdk-lib';
import {
  RestApi,
  LambdaIntegration,
  CognitoUserPoolsAuthorizer,
  AuthorizationType,
  Cors,
} from 'aws-cdk-lib/aws-apigateway';
import {
  Dashboard,
  GraphWidget,
  Metric,
  Alarm,
  ComparisonOperator,
} from 'aws-cdk-lib/aws-cloudwatch';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { stats } from './functions/stats/resource';

const backend = defineBackend({ auth, data, storage, stats });

const stack = backend.createStack('wapsi-rest-stack');
const fn = backend.stats.resources.lambda;

// Lambda -> DynamoDB (read only)
const table = backend.data.resources.tables['Item'];
table.grantReadData(fn);
backend.stats.addEnvironment('ITEM_TABLE', table.tableName);

// REST API protected by Cognito
const api = new RestApi(stack, 'WapsiRestApi', {
  restApiName: 'wapsi-api',
  deployOptions: { stageName: 'prod' },
  defaultCorsPreflightOptions: {
    allowOrigins: Cors.ALL_ORIGINS,
    allowMethods: Cors.ALL_METHODS,
    allowHeaders: Cors.DEFAULT_HEADERS,
  },
});
const authorizer = new CognitoUserPoolsAuthorizer(stack, 'CognitoAuth', {
  cognitoUserPools: [backend.auth.resources.userPool],
});
api.root.addResource('stats').addMethod('GET', new LambdaIntegration(fn), {
  authorizer,
  authorizationType: AuthorizationType.COGNITO,
});

// CloudWatch alarm + dashboard (names must be unique per environment)
const envName = process.env.AWS_BRANCH ?? 'sandbox';
const errors = fn.metricErrors({ period: Duration.minutes(1) });
new Alarm(stack, 'StatsErrorsAlarm', {
  alarmName: `wapsi-stats-errors-${envName}`,
  metric: errors,
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
});
new Dashboard(stack, 'WapsiDashboard', {
  dashboardName: `Wapsi-${envName}`,
  widgets: [
    [
      new GraphWidget({
        title: 'Stats Lambda: invocations and errors',
        left: [fn.metricInvocations(), errors],
      }),
      new GraphWidget({
        title: 'Custom metric: StatsRequests',
        left: [new Metric({ namespace: 'Wapsi', metricName: 'StatsRequests', statistic: 'Sum' })],
      }),
    ],
  ],
});

backend.addOutput({
  custom: {
    API: {
      'wapsi-api': {
        endpoint: api.url,
        region: Stack.of(api).region,
        apiName: 'wapsi-api',
      },
    },
  },
});
