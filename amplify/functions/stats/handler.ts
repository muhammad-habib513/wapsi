import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient());

export const handler = async () => {
  const counts: Record<string, number> = { LOST: 0, FOUND: 0, RETURNED: 0 };
  let key: Record<string, unknown> | undefined;

  do {
    const r = await ddb.send(
      new ScanCommand({
        TableName: process.env.ITEM_TABLE,
        ProjectionExpression: '#s',
        ExpressionAttributeNames: { '#s': 'status' },
        ExclusiveStartKey: key,
      }),
    );
    for (const i of r.Items ?? []) {
      const s = i.status as string;
      counts[s] = (counts[s] ?? 0) + 1;
    }
    key = r.LastEvaluatedKey;
  } while (key);

  // CloudWatch Embedded Metric Format -> becomes a custom metric automatically
  console.log(
    JSON.stringify({
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          {
            Namespace: 'Wapsi',
            Dimensions: [[]],
            Metrics: [{ Name: 'StatsRequests', Unit: 'Count' }],
          },
        ],
      },
      StatsRequests: 1,
      ...counts,
    }),
  );

  return {
    statusCode: 200,
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(counts),
  };
};
