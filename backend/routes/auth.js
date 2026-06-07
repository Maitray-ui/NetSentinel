const express = require("express");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/user");

const router = express.Router();

function isDatabaseReady() {
    return mongoose.connection.readyState === 1;
}

// REGISTER
router.post("/register", async (req, res) => {
    const { username, password } = req.body;

    try {
        if (!isDatabaseReady()) {
            return res.status(503).render("register", {
                error: "Database unavailable. Use demo login for offline presentation mode."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await User.create({
            username,
            password: hashedPassword
        });

        res.redirect("/login");
    } catch (err) {
        res.status(400).render("register", { error: "User already exists" });
    }
});

// LOGIN
router.post("/login", async (req, res) => {
    const { username, password } = req.body;

    if (!isDatabaseReady()) {
        return res.status(503).render("login", {
            error: "Database unavailable. Use Continue Demo for offline presentation mode."
        });
    }

    try {
        const user = await User.findOne({ username });
        if (!user) return res.status(400).render("login", { error: "User not found" });

        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(400).render("login", { error: "Wrong password" });

        req.session.userId = user._id;
    } catch (err) {
        return res.status(503).render("login", {
            error: "Database unavailable. Use Continue Demo for offline presentation mode."
        });
    }
    res.redirect("/dashboard");
});

router.post("/demo-login", (req, res) => {
    req.session.userId = "demo-user";
    req.session.demoMode = true;
    res.redirect("/dashboard");
});

// LOGOUT
router.get("/logout", (req, res) => {
    req.session.destroy(() => {
        res.redirect("/login");
    });
});

module.exports = router;
