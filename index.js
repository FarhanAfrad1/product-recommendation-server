const express = require('express');
const cors = require('cors')
const admin = require("firebase-admin");
require('dotenv').config()
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const app = express();
const port = process.env.PORT || 3000;


const decoded = Buffer.from(process.env.FIRE_KEY, 'base64').toString('utf-8');
const serviceAccount = JSON.parse(decoded);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

// middleware
app.use(express.json());
app.use(
    cors({
        origin: [
            "http://localhost:5173",
            "https://product-recommendation-b8596.web.app",
        ],
        methods: [
            "GET",
            "POST",
            "PUT",
            "PATCH",
            "DELETE"
        ],
        credentials: true
    })
);

const verifyToken = async (req, res, next) => {

    const authHeader = req.headers?.authorization;
    console.log(authHeader.split(" ")[1])
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).send({ message: 'unauthorized access' });
    }
    const token = authHeader.split(" ")[1];

    try {
        console.log("i am trying")
        const decoded = await admin.auth().verifyIdToken(token);
        req.user = decoded;
        next();
    } catch (error) {
        console.log("i am in error")
        return res.status(401).send({ message: 'unauthorized access' })
    }

}

const verifyEmail = (req, res, next) => {

    const email = req?.query?.email || req.user.email;
    console.log(req.user.email, "email from firebase")
    if (req.user.email !== email) {
        return res.status(403).send({ message: "forbidden access" })
    }
    next();
}




const uri = `mongodb+srv://${process.env.MONGO_USER}:${process.env.MONGO_PASS}@cluster0.6twsrwn.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        // Connect the client to the server	(optional starting in v4.7)
        // await client.connect();
        const queriesCollection = client.db("product-recom").collection('queriesCollection');
        const recommendationCollection = client.db("product-recom").collection('recommendationCollection')


        app.post('/queries', async (req, res) => {
            const query = req.body;
            const createdAt = new Date();
            query.createdAt = createdAt;
            const result = await queriesCollection.insertOne(query);
            res.send(result)
        })

        app.get('/queries', async (req, res) => {
            const searchText = req.query.search;

            let query = {};
            if (searchText) {
                query = {
                    name: { $regex: searchText, $options: 'i' }
                };
            }

            const result = await queriesCollection
                .find(query)
                .sort({ createdAt: -1 })
                .toArray();

            res.send(result);
        })

        app.get('/userqueries', verifyToken, verifyEmail, async (req, res) => {
            const email = req?.query?.email;
            const query = {
                userEmail: email
            }
            const result = await queriesCollection.find(query).sort({ createdAt: -1 }).toArray();
            res.send(result);
        })
        app.get('/queries/:id', verifyToken, verifyEmail, async (req, res) => {
            const id = req.params.id;
            const cursor = { _id: new ObjectId(id) };
            const result = await queriesCollection.findOne(cursor);
            res.send(result);
        })
        app.delete('/queries/:id', verifyToken, verifyEmail, async (req, res) => {
            const id = req.params.id;
            const cursor = { _id: new ObjectId(id) };
            const result = await queriesCollection.deleteOne(cursor);
            res.send(result);
        })
        app.patch('/queries/:id', verifyToken, verifyEmail, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const updatedDoc = req.body;
            const updatedQuery = {
                $set: updatedDoc
            }
            const result = await queriesCollection.updateOne(query, updatedQuery);
            res.send(result);
        })

        app.post('/recommendation', async (req, res) => {
            const recommendedProduct = req.body;
            const createdAt = new Date();
            recommendedProduct.createdAt = createdAt;

            // 🔑 check if user already recommended this query
            const alreadyExists = await recommendationCollection.findOne({
                queryId: recommendedProduct.queryId,
                recommenderEmail: recommendedProduct.recommenderEmail
            });

            if (alreadyExists) {
                return res.status(400).send({ message: "Already recommended" });
            }

            // if not exists → insert
            const cursor = { _id: new ObjectId(recommendedProduct.queryId) };
            await queriesCollection.updateOne(cursor, { $inc: { recommendationCount: 1 } });

            const result = await recommendationCollection.insertOne(recommendedProduct);
            res.send(result);
        });


        app.get('/recommendation', verifyToken, verifyEmail, async (req, res) => {
            const email = req.query?.email;
            const cursor = { userEmail: email };
            const result = await recommendationCollection.find(cursor).sort({ createdAt: -1 }).toArray();
            res.send(result);
        })
        app.get('/personalrecommendation', verifyToken, verifyEmail, async (req, res) => {
            const email = req.query?.email;
            const cursor = { recommenderEmail: email };
            const result = await recommendationCollection.find(cursor).sort({ createdAt: -1 }).toArray();
            res.send(result);
        })
        app.delete('/recommendation/:id', verifyToken, verifyEmail, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const recommendedProduct = await recommendationCollection.findOne(query);
            const cursor = { _id: new ObjectId(recommendedProduct.queryId) };
            const updateRecommendationCount = await queriesCollection.updateOne(cursor, { $inc: { recommendationCount: -1 } })
            const result = await recommendationCollection.deleteOne(query);
            res.send(result);
        })
        app.get('/recommendations/:queryId', async (req, res) => {
            const queryId = req.params.queryId;
            const result = await recommendationCollection
                .find({ queryId })
                .sort({ createdAt: -1 })
                .toArray();
            res.send(result);
        });





















        // Send a ping to confirm a successful connection
        // await client.db("admin").command({ ping: 1 });
        // console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        // await client.close();
    }
}
run().catch(console.dir);


app.get('/', (req, res) => {
    res.send("hello world");
})

app.listen(port, () => {
    console.log(`app is running on ${port}`)
})
